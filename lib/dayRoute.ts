import type { Day, Hotel } from "./types";

export const MAP_TILE_CONFIG = {
  url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
} as const;

export type DayRoutePin = {
  stopId: string;
  order: number;
  name: string;
  time: string;
  category: string;
  lat: number;
  lng: number;
  isActive: boolean;
  isVisited: boolean;
  isDimmed: boolean;
  offset: [number, number];
};

export type DayRouteHotelPin = {
  name: string;
  lat: number;
  lng: number;
  offset: [number, number];
};

export type DayRouteModel = {
  dayId: string | null;
  pins: DayRoutePin[];
  polyline: Array<[number, number]>;
  hotelPin: DayRouteHotelPin | null;
  fitPoints: Array<[number, number]>;
  missingStops: Array<{ stopId: string; order: number; name: string }>;
  missingHotel: boolean;
  totalDistanceMeters: number;
};

const EARTH_RADIUS_M = 6_371_000;
const COLOCATED_THRESHOLD_M = 15;
const HOTEL_FIT_MAX_DISTANCE_M = 100_000;

/** Returns true when `point` carries finite coordinates inside WGS84 bounds. */
export function hasCoords(
  point: { lat?: number; lng?: number } | null | undefined,
): point is { lat: number; lng: number } {
  if (!point) return false;
  return (
    typeof point.lat === "number" &&
    typeof point.lng === "number" &&
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    Math.abs(point.lat) <= 90 &&
    Math.abs(point.lng) <= 180
  );
}

/** Computes great-circle distance in meters between two WGS84 points. */
export function haversineMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const lat1 = toRad(aLat);
  const lat2 = toRad(bLat);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Formats a distance in meters as compact `m` or `km` display text. */
export function formatRouteDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return "0m";
  if (meters < 1000) return `${Math.round(meters)}m`;
  return `${(meters / 1000).toFixed(1)}km`;
}

/** Resolves the Day whose Day route should be displayed in the map panel. */
export function resolveFocusedDay(
  days: readonly Day[],
  activeDay: string,
  selectedDayId?: string | null,
  preferredDayId?: string | null,
): Day | null {
  if (days.length === 0) return null;
  if (activeDay !== "all") {
    return days.find((day) => day.id === activeDay) ?? days[0];
  }
  // Check preferredDayId before selectedDayId so day-switcher pills override a previously selected Stop's Day.
  if (preferredDayId) {
    const preferred = days.find((day) => day.id === preferredDayId);
    if (preferred) return preferred;
  }
  if (selectedDayId) {
    const selected = days.find((day) => day.id === selectedDayId);
    if (selected) return selected;
  }
  return days[0];
}

function assignClusterOffsets(pins: Array<{ lat: number; lng: number }>): Array<[number, number]> {
  const offsets: Array<[number, number]> = pins.map(() => [0, 0]);
  const visited = new Array<boolean>(pins.length).fill(false);

  for (let i = 0; i < pins.length; i += 1) {
    if (visited[i]) continue;
    const cluster = [i];
    visited[i] = true;
    for (let j = i + 1; j < pins.length; j += 1) {
      if (visited[j]) continue;
      if (haversineMeters(pins[i].lat, pins[i].lng, pins[j].lat, pins[j].lng) < COLOCATED_THRESHOLD_M) {
        cluster.push(j);
        visited[j] = true;
      }
    }
    if (cluster.length === 1) continue;
    const radius = cluster.length === 2 ? 13 : 16;
    cluster.forEach((pinIdx, k) => {
      const angle = (2 * Math.PI * k) / cluster.length;
      offsets[pinIdx] = [Math.round(Math.cos(angle) * radius), Math.round(Math.sin(angle) * radius)];
    });
  }

  return offsets;
}

function toStringSet(values?: Set<string> | readonly string[]): Set<string> {
  if (!values) return new Set<string>();
  return values instanceof Set ? values : new Set(values);
}

/** Builds the pure Day route view-model for a single Day and reference hotel. */
export function buildDayRouteModel(params: {
  day: Day | null;
  hotel: Hotel;
  selectedStopId?: string | null;
  visited?: Set<string> | readonly string[];
  activeCategories?: Set<string> | readonly string[];
}): DayRouteModel {
  const { day, hotel, selectedStopId = null } = params;
  const visitedSet = toStringSet(params.visited);
  const categorySet = toStringSet(params.activeCategories);

  const hotelName = hotel.displayName || hotel.name || "숙소";
  const hotelCoords = hasCoords(hotel) ? { name: hotelName, lat: hotel.lat, lng: hotel.lng } : null;
  const missingHotel = Boolean((hotel.query || hotel.name) && !hotelCoords);

  if (!day) {
    const hotelPin: DayRouteHotelPin | null = hotelCoords
      ? { ...hotelCoords, offset: [0, 0] }
      : null;
    return {
      dayId: null,
      pins: [],
      polyline: [],
      hotelPin,
      fitPoints: hotelPin ? [[hotelPin.lat, hotelPin.lng]] : [],
      missingStops: [],
      missingHotel,
      totalDistanceMeters: 0,
    };
  }

  const rawPins: Array<Omit<DayRoutePin, "offset">> = [];
  const missingStops: Array<{ stopId: string; order: number; name: string }> = [];

  day.stops.forEach((stop, index) => {
    const order = index + 1;
    if (!hasCoords(stop)) {
      missingStops.push({ stopId: stop.id, order, name: stop.name });
      return;
    }
    const isDimmed = categorySet.size > 0 && !categorySet.has(stop.category);
    rawPins.push({
      stopId: stop.id,
      order,
      name: stop.name,
      time: stop.time,
      category: stop.category,
      lat: stop.lat,
      lng: stop.lng,
      isActive: selectedStopId === stop.id,
      isVisited: visitedSet.has(`${day.id}:${stop.id}`),
      isDimmed,
    });
  });

  const offsets = assignClusterOffsets(rawPins);
  const pins: DayRoutePin[] = rawPins.map((pin, idx) => ({
    ...pin,
    offset: offsets[idx],
  }));

  const hotelOffset: [number, number] =
    hotelCoords &&
    pins.some(
      (pin) => haversineMeters(hotelCoords.lat, hotelCoords.lng, pin.lat, pin.lng) < COLOCATED_THRESHOLD_M,
    )
      ? [-18, -10]
      : [0, 0];
  const hotelPin: DayRouteHotelPin | null = hotelCoords
    ? { ...hotelCoords, offset: hotelOffset }
    : null;

  const polyline: Array<[number, number]> = pins.map((pin) => [pin.lat, pin.lng]);
  let totalDistanceMeters = 0;
  for (let i = 1; i < pins.length; i += 1) {
    totalDistanceMeters += haversineMeters(
      pins[i - 1].lat,
      pins[i - 1].lng,
      pins[i].lat,
      pins[i].lng,
    );
  }

  const fitPoints: Array<[number, number]> = [...polyline];
  if (hotelPin) {
    if (pins.length === 0) {
      fitPoints.push([hotelPin.lat, hotelPin.lng]);
    } else {
      const avgLat = pins.reduce((sum, p) => sum + p.lat, 0) / pins.length;
      const avgLng = pins.reduce((sum, p) => sum + p.lng, 0) / pins.length;
      // Exclude far-away reference hotels (e.g., airport/transit days) so route pins stay legible.
      if (haversineMeters(avgLat, avgLng, hotelPin.lat, hotelPin.lng) <= HOTEL_FIT_MAX_DISTANCE_M) {
        fitPoints.push([hotelPin.lat, hotelPin.lng]);
      }
    }
  }

  return {
    dayId: day.id,
    pins,
    polyline,
    hotelPin,
    fitPoints,
    missingStops,
    missingHotel,
    totalDistanceMeters,
  };
}
