import { addDays, dateRange, isIsoDate, monthDay, safeHeroUrl } from "./format";
import { newId } from "./ids";
import { isThemeId } from "./themes";
import {
  TIP_TONES,
  TRAVEL_MODES,
  type ChecklistItem,
  type ChecklistItemPatch,
  type Day,
  type DayPatch,
  type FlightLeg,
  type FlightPatch,
  type HotelPatch,
  type Op,
  type Stop,
  type StopPatch,
  type TipPatch,
  type TipTone,
  type TransportInfo,
  type TransportPatch,
  type TravelMode,
  type Trip,
  type TripMetaPatch,
  type TripTip,
} from "./types";

export type ApplyResult = {
  trip: Trip;
  applied: number;
  warnings: string[];
  touchedDayIds: string[];
  touchedStopIds: string[];
};

export const OP_LIMITS = {
  ops: 40,
  name: 120,
  category: 30,
  note: 600,
  query: 200,
  time: 24,
  tags: 10,
  tag: 30,
  stopsPerDay: 24,
  daysPerTrip: 60,
  flights: 20,
  transports: 20,
  tips: 60,
  checklist: 120,
  bullets: 12,
  bullet: 240,
  aiConstraints: 10,
  aiConstraintChars: 600,
} as const;

const LIMITS = OP_LIMITS;

function requiredText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : undefined;
}

function clearableText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.trim().slice(0, max);
}

function stringList(
  value: unknown,
  maxItems: number = LIMITS.tags,
  maxChars: number = LIMITS.tag,
): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .map((item) => requiredText(item, maxChars))
    .filter((item): item is string => Boolean(item))
    .slice(0, maxItems);
}

function bulletList(value: unknown): string[] | undefined {
  return stringList(value, LIMITS.bullets, LIMITS.bullet);
}

function tipTone(value: unknown): TipTone | undefined {
  return TIP_TONES.find((t) => t === value);
}

function safeUrlPatch(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  if (raw.trim() === "") return "";
  const safe = safeHeroUrl(raw);
  return safe || undefined;
}

function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function coordinate(value: unknown, limit: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  if (Math.abs(value) > limit) return undefined;
  return value;
}

function coordinateOrNull(value: unknown, limit: number): number | null | undefined {
  if (value === null) return null;
  return coordinate(value, limit);
}

function travelMode(value: unknown): TravelMode | undefined {
  return TRAVEL_MODES.find((m) => m === value);
}

function ordinal(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.trunc(value);
}

function stopFrom(raw: unknown): Stop | null {
  if (!raw || typeof raw !== "object") return null;
  const source = raw as Record<string, unknown>;
  const name = requiredText(source.name, LIMITS.name);
  if (!name) return null;

  const stop: Stop = {
    id: newId("stop"),
    time: clearableText(source.time, LIMITS.time) ?? "",
    name,
    category: requiredText(source.category, LIMITS.category) ?? "일정",
    query: requiredText(source.query, LIMITS.query) ?? name,
    note: clearableText(source.note, LIMITS.note) ?? "",
    tags: stringList(source.tags) ?? [],
  };

  const lat = coordinate(source.lat, 90);
  const lng = coordinate(source.lng, 180);
  if (lat !== undefined) stop.lat = lat;
  if (lng !== undefined) stop.lng = lng;
  if (bool(source.booked) === true) stop.booked = true;
  if (bool(source.free) === true) stop.free = true;
  return stop;
}

function stopPatchFrom(raw: unknown): StopPatch {
  const patch: StopPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;

  const name = requiredText(s.name, LIMITS.name);
  const time = clearableText(s.time, LIMITS.time);
  const category = requiredText(s.category, LIMITS.category);
  const query = requiredText(s.query, LIMITS.query);
  const note = clearableText(s.note, LIMITS.note);
  const tags = stringList(s.tags);
  const lat = coordinateOrNull(s.lat, 90);
  const lng = coordinateOrNull(s.lng, 180);
  const booked = bool(s.booked);
  const free = bool(s.free);

  if (name !== undefined) patch.name = name;
  if (time !== undefined) patch.time = time;
  if (category !== undefined) patch.category = category;
  if (query !== undefined) patch.query = query;
  if (note !== undefined) patch.note = note;
  if (tags !== undefined) patch.tags = tags;
  if (lat !== undefined) patch.lat = lat;
  if (lng !== undefined) patch.lng = lng;
  if (booked !== undefined) patch.booked = booked;
  if (free !== undefined) patch.free = free;
  return patch;
}

function dayPatchFrom(raw: unknown): DayPatch {
  const patch: DayPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  if (isIsoDate(s.date)) patch.date = s.date;
  const title = requiredText(s.title, LIMITS.name);
  const summary = clearableText(s.summary, LIMITS.note);
  const mode = travelMode(s.travelMode);
  if (title !== undefined) patch.title = title;
  if (summary !== undefined) patch.summary = summary;
  if (mode !== undefined) patch.travelMode = mode;
  return patch;
}

function hotelPatchFrom(raw: unknown): HotelPatch {
  const patch: HotelPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  const name = requiredText(s.name, LIMITS.name);
  const displayName = requiredText(s.displayName, LIMITS.name);
  const query = requiredText(s.query, LIMITS.query);
  const address = clearableText(s.address, LIMITS.query);
  const note = clearableText(s.note, LIMITS.note);
  const lat = coordinate(s.lat, 90);
  const lng = coordinate(s.lng, 180);
  if (name !== undefined) patch.name = name;
  if (displayName !== undefined) patch.displayName = displayName;
  if (query !== undefined) patch.query = query;
  if (address !== undefined) patch.address = address;
  if (note !== undefined) patch.note = note;
  if (lat !== undefined) patch.lat = lat;
  if (lng !== undefined) patch.lng = lng;
  return patch;
}

export function normalizeTripMetaPatch(raw: unknown): TripMetaPatch {
  const patch: TripMetaPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  const title = requiredText(s.title, LIMITS.name);
  const destination = clearableText(s.destination, LIMITS.name);
  const eyebrow = clearableText(s.eyebrow, LIMITS.name);
  if (title !== undefined) patch.title = title;
  if (destination !== undefined) patch.destination = destination;
  if (eyebrow !== undefined) patch.eyebrow = eyebrow;
  const heroImage = safeUrlPatch(s.heroImage);
  if (heroImage !== undefined) patch.heroImage = heroImage;
  if (isIsoDate(s.startDate)) patch.startDate = s.startDate;
  if (isIsoDate(s.endDate)) patch.endDate = s.endDate;
  return patch;
}

export function applyTripMetaPatch(trip: Trip, patch: TripMetaPatch): Trip {
  const nextStart = patch.startDate ?? trip.startDate;
  const rawEnd = patch.endDate ?? trip.endDate;
  const nextEnd = nextStart && rawEnd && rawEnd < nextStart ? nextStart : rawEnd;
  const datesChanged = nextStart !== trip.startDate || nextEnd !== trip.endDate;
  const nextEyebrow =
    patch.eyebrow !== undefined
      ? patch.eyebrow
      : datesChanged && nextStart && nextEnd
        ? dateRange(nextStart, nextEnd)
        : trip.eyebrow;

  return {
    ...trip,
    ...patch,
    startDate: nextStart,
    endDate: nextEnd,
    eyebrow: nextEyebrow,
  };
}

function flightFrom(raw: unknown, preserveId = false): FlightLeg | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const flightNumber = clearableText(s.flightNumber, LIMITS.category) ?? "";
  const from = clearableText(s.from, LIMITS.name) ?? "";
  const to = clearableText(s.to, LIMITS.name) ?? "";
  if (!flightNumber && !(from && to)) return null;

  const flight: FlightLeg = {
    id: preserveId ? (requiredText(s.id, 80) ?? newId("flight")) : newId("flight"),
    label: requiredText(s.label, LIMITS.name) ?? "항공편",
    airline: clearableText(s.airline, LIMITS.name) ?? "",
    flightNumber,
    date: clearableText(s.date, LIMITS.time) ?? "",
    from,
    to,
    departTime: clearableText(s.departTime, LIMITS.time) ?? "",
    arriveTime: clearableText(s.arriveTime, LIMITS.time) ?? "",
  };
  const duration = requiredText(s.duration, LIMITS.time);
  const terminal = requiredText(s.terminal, LIMITS.name);
  const note = requiredText(s.note, LIMITS.note);
  if (duration) flight.duration = duration;
  if (terminal) flight.terminal = terminal;
  if (note) flight.note = note;
  return flight;
}

function flightPatchFrom(raw: unknown): FlightPatch {
  const patch: FlightPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  const label = requiredText(s.label, LIMITS.name);
  const airline = clearableText(s.airline, LIMITS.name);
  const flightNumber = clearableText(s.flightNumber, LIMITS.category);
  const date = clearableText(s.date, LIMITS.time);
  const from = clearableText(s.from, LIMITS.name);
  const to = clearableText(s.to, LIMITS.name);
  const departTime = clearableText(s.departTime, LIMITS.time);
  const arriveTime = clearableText(s.arriveTime, LIMITS.time);
  const duration = clearableText(s.duration, LIMITS.time);
  const terminal = clearableText(s.terminal, LIMITS.name);
  const note = clearableText(s.note, LIMITS.note);
  if (label !== undefined) patch.label = label;
  if (airline !== undefined) patch.airline = airline;
  if (flightNumber !== undefined) patch.flightNumber = flightNumber;
  if (date !== undefined) patch.date = date;
  if (from !== undefined) patch.from = from;
  if (to !== undefined) patch.to = to;
  if (departTime !== undefined) patch.departTime = departTime;
  if (arriveTime !== undefined) patch.arriveTime = arriveTime;
  if (duration !== undefined) patch.duration = duration;
  if (terminal !== undefined) patch.terminal = terminal;
  if (note !== undefined) patch.note = note;
  return patch;
}

function transportFrom(raw: unknown, preserveId = false): TransportInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const title = requiredText(s.title, LIMITS.name);
  if (!title) return null;

  const transport: TransportInfo = {
    id: preserveId ? (requiredText(s.id, 80) ?? newId("transport")) : newId("transport"),
    title,
    tags: stringList(s.tags) ?? [],
    details: bulletList(s.details) ?? [],
  };
  const subtitle = requiredText(s.subtitle, LIMITS.name);
  const badge = requiredText(s.badge, LIMITS.category);
  const linkUrl = safeHeroUrl(s.linkUrl);
  const linkLabel = requiredText(s.linkLabel, LIMITS.name);
  if (subtitle) transport.subtitle = subtitle;
  if (badge) transport.badge = badge;
  if (linkUrl) transport.linkUrl = linkUrl;
  if (linkLabel) transport.linkLabel = linkLabel;
  return transport;
}

function transportPatchFrom(raw: unknown): TransportPatch {
  const patch: TransportPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  const title = requiredText(s.title, LIMITS.name);
  const subtitle = clearableText(s.subtitle, LIMITS.name);
  const badge = clearableText(s.badge, LIMITS.category);
  const tags = stringList(s.tags);
  const details = bulletList(s.details);
  const linkLabel = clearableText(s.linkLabel, LIMITS.name);
  const linkUrl = safeUrlPatch(s.linkUrl);
  if (title !== undefined) patch.title = title;
  if (subtitle !== undefined) patch.subtitle = subtitle;
  if (badge !== undefined) patch.badge = badge;
  if (tags !== undefined) patch.tags = tags;
  if (details !== undefined) patch.details = details;
  if (linkUrl !== undefined) patch.linkUrl = linkUrl;
  if (linkLabel !== undefined) patch.linkLabel = linkLabel;
  return patch;
}

function tipFrom(raw: unknown, preserveId = false): TripTip | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const title = requiredText(s.title, LIMITS.name);
  if (!title) return null;

  const tip: TripTip = {
    id: preserveId ? (requiredText(s.id, 80) ?? newId("tip")) : newId("tip"),
    category: requiredText(s.category, LIMITS.category) ?? "일반",
    title,
    tone: tipTone(s.tone) ?? "neutral",
    bullets: bulletList(s.bullets) ?? [],
  };
  const badge = requiredText(s.badge, LIMITS.category);
  const location = requiredText(s.location, LIMITS.name);
  const linkUrl = safeHeroUrl(s.linkUrl);
  const linkLabel = requiredText(s.linkLabel, LIMITS.name);
  if (badge) tip.badge = badge;
  if (location) tip.location = location;
  if (linkUrl) tip.linkUrl = linkUrl;
  if (linkLabel) tip.linkLabel = linkLabel;
  return tip;
}

function tipPatchFrom(raw: unknown): TipPatch {
  const patch: TipPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  const category = requiredText(s.category, LIMITS.category);
  const title = requiredText(s.title, LIMITS.name);
  const badge = clearableText(s.badge, LIMITS.category);
  const tone = tipTone(s.tone);
  const bullets = bulletList(s.bullets);
  const location = clearableText(s.location, LIMITS.name);
  const linkLabel = clearableText(s.linkLabel, LIMITS.name);
  const linkUrl = safeUrlPatch(s.linkUrl);
  if (category !== undefined) patch.category = category;
  if (title !== undefined) patch.title = title;
  if (badge !== undefined) patch.badge = badge;
  if (tone !== undefined) patch.tone = tone;
  if (bullets !== undefined) patch.bullets = bullets;
  if (location !== undefined) patch.location = location;
  if (linkUrl !== undefined) patch.linkUrl = linkUrl;
  if (linkLabel !== undefined) patch.linkLabel = linkLabel;
  return patch;
}

function checklistItemFrom(raw: unknown, preserveId = false): ChecklistItem | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const text = requiredText(s.text, LIMITS.bullet);
  if (!text) return null;

  const item: ChecklistItem = {
    id: preserveId ? (requiredText(s.id, 80) ?? newId("check")) : newId("check"),
    category: requiredText(s.category, LIMITS.category) ?? "일반 준비물",
    text,
  };
  const note = requiredText(s.note, LIMITS.note);
  if (note) item.note = note;
  if (bool(s.essential) === true) item.essential = true;
  return item;
}

function checklistItemPatchFrom(raw: unknown): ChecklistItemPatch {
  const patch: ChecklistItemPatch = {};
  if (!raw || typeof raw !== "object") return patch;
  const s = raw as Record<string, unknown>;
  const category = requiredText(s.category, LIMITS.category);
  const text = requiredText(s.text, LIMITS.bullet);
  const note = clearableText(s.note, LIMITS.note);
  const essential = bool(s.essential);
  if (category !== undefined) patch.category = category;
  if (text !== undefined) patch.text = text;
  if (note !== undefined) patch.note = note;
  if (essential !== undefined) patch.essential = essential;
  return patch;
}

function nextDayDate(trip: Trip): string {
  if (trip.days.length === 0) {
    return trip.startDate && isIsoDate(trip.startDate) ? trip.startDate : new Date().toISOString().slice(0, 10);
  }
  const last = trip.days[trip.days.length - 1].date;
  return isIsoDate(last) ? addDays(last, 1) : new Date().toISOString().slice(0, 10);
}

/** Validates untrusted AI/client operations against an evolving virtual trip state. */
export function normalizeOps(raw: unknown, trip: Trip): { ops: Op[]; dropped: string[] } {
  const ops: Op[] = [];
  const dropped: string[] = [];

  if (!Array.isArray(raw)) {
    return { ops, dropped: ["변경 목록을 읽지 못했습니다."] };
  }

  let virtual = trip;

  for (const entry of raw.slice(0, LIMITS.ops)) {
    if (!entry || typeof entry !== "object") {
      dropped.push("형식이 맞지 않는 변경 1건을 건너뛰었습니다.");
      continue;
    }
    const source = entry as Record<string, unknown>;
    const kind = typeof source.op === "string" ? source.op : "";
    const dayId = typeof source.dayId === "string" ? source.dayId : "";
    const stopId = typeof source.stopId === "string" ? source.stopId : "";
    const day = virtual.days.find((d) => d.id === dayId);
    const stop = day?.stops.find((s) => s.id === stopId);

    let accepted: Op | null = null;

    switch (kind) {
      case "add_stop": {
        if (!day) {
          dropped.push(`없는 날짜(${dayId || "?"})에 장소를 추가하려 해 건너뛰었습니다.`);
          break;
        }
        if (day.stops.length >= LIMITS.stopsPerDay) {
          dropped.push(`${day.title} 일정이 너무 많아 장소를 더 넣지 못했습니다.`);
          break;
        }
        const stopValue = stopFrom(source.stop);
        if (!stopValue) {
          dropped.push("이름 없는 장소 추가를 건너뛰었습니다.");
          break;
        }
        accepted = { op: "add_stop", dayId, stop: stopValue, index: ordinal(source.index) };
        break;
      }
      case "update_stop": {
        if (!day || !stop) {
          dropped.push("없는 장소를 수정하려 해 건너뛰었습니다.");
          break;
        }
        const patch = stopPatchFrom(source.patch ?? source.stop);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 장소 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "update_stop", dayId, stopId, patch };
        break;
      }
      case "delete_stop": {
        if (!day || !stop) {
          dropped.push("없는 장소를 삭제하려 해 건너뛰었습니다.");
          break;
        }
        accepted = { op: "delete_stop", dayId, stopId };
        break;
      }
      case "move_stop": {
        if (!day || !stop) {
          dropped.push("없는 장소를 옮기려 해 건너뛰었습니다.");
          break;
        }
        const toIndex = ordinal(source.toIndex ?? source.index);
        if (toIndex === undefined) {
          dropped.push("이동 위치가 없어 순서 변경을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "move_stop", dayId, stopId, toIndex };
        break;
      }
      case "add_day": {
        if (virtual.days.length >= LIMITS.daysPerTrip) {
          dropped.push("여행 일수가 너무 많아 날짜를 더 추가하지 못했습니다.");
          break;
        }
        const sourceDay =
          source.day && typeof source.day === "object" ? (source.day as Record<string, unknown>) : {};
        const date = isIsoDate(sourceDay.date) ? sourceDay.date : nextDayDate(virtual);
        const stops = Array.isArray(sourceDay.stops)
          ? sourceDay.stops
              .slice(0, LIMITS.stopsPerDay)
              .map((item) => stopFrom(item))
              .filter((item): item is Stop => item !== null)
          : [];
        accepted = {
          op: "add_day",
          index: ordinal(source.index),
          day: {
            id: newId("day"),
            date,
            title: requiredText(sourceDay.title, LIMITS.name) ?? `${monthDay(date)} 일정`,
            summary: clearableText(sourceDay.summary, LIMITS.note) ?? "",
            travelMode: travelMode(sourceDay.travelMode) ?? "walking",
            stops,
          },
        };
        break;
      }
      case "update_day": {
        if (!day) {
          dropped.push("없는 날짜를 수정하려 해 건너뛰었습니다.");
          break;
        }
        const patch = dayPatchFrom(source.patch ?? source.day);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 날짜 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "update_day", dayId, patch };
        break;
      }
      case "delete_day": {
        if (!day) {
          dropped.push("없는 날짜를 삭제하려 해 건너뛰었습니다.");
          break;
        }
        if (virtual.days.length <= 1) {
          dropped.push("마지막 남은 날짜는 삭제하지 않았습니다.");
          break;
        }
        accepted = { op: "delete_day", dayId };
        break;
      }
      case "set_travel_mode": {
        if (!day) {
          dropped.push("없는 날짜의 이동 수단을 바꾸려 해 건너뛰었습니다.");
          break;
        }
        const mode = travelMode(source.travelMode ?? source.patch);
        if (!mode) {
          dropped.push("이동 수단 값이 올바르지 않아 건너뛰었습니다.");
          break;
        }
        accepted = { op: "set_travel_mode", dayId, travelMode: mode };
        break;
      }
      case "set_theme": {
        if (!isThemeId(source.theme)) {
          dropped.push("없는 테마 이름이라 테마 변경을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "set_theme", theme: source.theme };
        break;
      }
      case "set_hotel": {
        const patch = hotelPatchFrom(source.patch ?? source.hotel);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 숙소 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "set_hotel", patch };
        break;
      }
      case "set_trip": {
        const patch = normalizeTripMetaPatch(source.patch ?? source.trip);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 여행 정보 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "set_trip", patch };
        break;
      }
      case "add_flight": {
        if ((virtual.flights ?? []).length >= LIMITS.flights) {
          dropped.push("항공편이 너무 많아 더 추가하지 못했습니다.");
          break;
        }
        const flight = flightFrom(source.flight);
        if (!flight) {
          dropped.push("항공편 정보가 부족해 추가를 건너뛰었습니다.");
          break;
        }
        accepted = { op: "add_flight", flight, index: ordinal(source.index) };
        break;
      }
      case "update_flight": {
        const flightId = typeof source.flightId === "string" ? source.flightId : "";
        if (!(virtual.flights ?? []).some((f) => f.id === flightId)) {
          dropped.push("없는 항공편을 수정하려 해 건너뛰었습니다.");
          break;
        }
        const patch = flightPatchFrom(source.patch ?? source.flight);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 항공편 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "update_flight", flightId, patch };
        break;
      }
      case "delete_flight": {
        const flightId = typeof source.flightId === "string" ? source.flightId : "";
        if (!(virtual.flights ?? []).some((f) => f.id === flightId)) {
          dropped.push("없는 항공편을 삭제하려 해 건너뛰었습니다.");
          break;
        }
        accepted = { op: "delete_flight", flightId };
        break;
      }
      case "add_transport": {
        if ((virtual.transports ?? []).length >= LIMITS.transports) {
          dropped.push("교통 정보가 너무 많아 더 추가하지 못했습니다.");
          break;
        }
        const transport = transportFrom(source.transport);
        if (!transport) {
          dropped.push("제목 없는 교통 정보 추가를 건너뛰었습니다.");
          break;
        }
        accepted = { op: "add_transport", transport, index: ordinal(source.index) };
        break;
      }
      case "update_transport": {
        const transportId = typeof source.transportId === "string" ? source.transportId : "";
        if (!(virtual.transports ?? []).some((t) => t.id === transportId)) {
          dropped.push("없는 교통 정보를 수정하려 해 건너뛰었습니다.");
          break;
        }
        const patch = transportPatchFrom(source.patch ?? source.transport);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 교통 정보 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "update_transport", transportId, patch };
        break;
      }
      case "delete_transport": {
        const transportId = typeof source.transportId === "string" ? source.transportId : "";
        if (!(virtual.transports ?? []).some((t) => t.id === transportId)) {
          dropped.push("없는 교통 정보를 삭제하려 해 건너뛰었습니다.");
          break;
        }
        accepted = { op: "delete_transport", transportId };
        break;
      }
      case "add_tip": {
        if ((virtual.tips ?? []).length >= LIMITS.tips) {
          dropped.push("여행 팁이 너무 많아 더 추가하지 못했습니다.");
          break;
        }
        const tip = tipFrom(source.tip);
        if (!tip) {
          dropped.push("제목 없는 팁 추가를 건너뛰었습니다.");
          break;
        }
        accepted = { op: "add_tip", tip, index: ordinal(source.index) };
        break;
      }
      case "update_tip": {
        const tipId = typeof source.tipId === "string" ? source.tipId : "";
        if (!(virtual.tips ?? []).some((t) => t.id === tipId)) {
          dropped.push("없는 팁을 수정하려 해 건너뛰었습니다.");
          break;
        }
        const patch = tipPatchFrom(source.patch ?? source.tip);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 팁 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "update_tip", tipId, patch };
        break;
      }
      case "delete_tip": {
        const tipId = typeof source.tipId === "string" ? source.tipId : "";
        if (!(virtual.tips ?? []).some((t) => t.id === tipId)) {
          dropped.push("없는 팁을 삭제하려 해 건너뛰었습니다.");
          break;
        }
        accepted = { op: "delete_tip", tipId };
        break;
      }
      case "add_checklist_item": {
        if ((virtual.checklist ?? []).length >= LIMITS.checklist) {
          dropped.push("체크리스트 항목이 너무 많아 더 추가하지 못했습니다.");
          break;
        }
        const item = checklistItemFrom(source.item);
        if (!item) {
          dropped.push("내용 없는 준비물 추가를 건너뛰었습니다.");
          break;
        }
        accepted = { op: "add_checklist_item", item, index: ordinal(source.index) };
        break;
      }
      case "update_checklist_item": {
        const itemId = typeof source.itemId === "string" ? source.itemId : "";
        if (!(virtual.checklist ?? []).some((i) => i.id === itemId)) {
          dropped.push("없는 준비물을 수정하려 해 건너뛰었습니다.");
          break;
        }
        const patch = checklistItemPatchFrom(source.patch ?? source.item);
        if (Object.keys(patch).length === 0) {
          dropped.push("바꿀 내용이 없는 준비물 수정을 건너뛰었습니다.");
          break;
        }
        accepted = { op: "update_checklist_item", itemId, patch };
        break;
      }
      case "delete_checklist_item": {
        const itemId = typeof source.itemId === "string" ? source.itemId : "";
        if (!(virtual.checklist ?? []).some((i) => i.id === itemId)) {
          dropped.push("없는 준비물을 삭제하려 해 건너뛰었습니다.");
          break;
        }
        accepted = { op: "delete_checklist_item", itemId };
        break;
      }
      default:
        dropped.push(`알 수 없는 변경(${kind || "?"})을 건너뛰었습니다.`);
    }

    if (accepted) {
      ops.push(accepted);
      virtual = applyOps(virtual, [accepted]).trip;
    }
  }

  return { ops, dropped };
}

function insertItem<T>(list: T[] | undefined, item: T, index: number | undefined): T[] {
  const next = [...(list ?? [])];
  const target = index === undefined ? next.length : Math.min(Math.max(index, 0), next.length);
  next.splice(target, 0, item);
  return next;
}

function updateItem<T extends { id: string }>(
  list: T[] | undefined,
  id: string,
  patch: Partial<Omit<T, "id">>,
  normalize?: (item: T) => T,
): T[] | null {
  const current = list ?? [];
  if (!current.some((item) => item.id === id)) return null;
  return current.map((item) => {
    if (item.id !== id) return item;
    const merged = { ...item, ...patch };
    return normalize ? normalize(merged) : merged;
  });
}

function omitEmptyLinkUrl<T extends { linkUrl?: string }>(item: T): T {
  if (item.linkUrl !== "") return item;
  const next = { ...item };
  delete next.linkUrl;
  return next;
}

function deleteItem<T extends { id: string }>(list: T[] | undefined, id: string): T[] | null {
  const current = list ?? [];
  if (!current.some((item) => item.id === id)) return null;
  return current.filter((item) => item.id !== id);
}

function coerceCollection<T>(
  raw: unknown,
  limit: number,
  build: (entry: unknown, preserveId: boolean) => T | null,
): T[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return raw
    .slice(0, limit)
    .map((entry) => build(entry, true))
    .filter((item): item is T => item !== null);
}

function parseStopTimeMinutes(time: string): number | null {
  const label = time.trim();
  const clock = /^(\d{1,2}):(\d{2})(?:\s*-.+)?$/.exec(label);
  if (clock) {
    const hours = Number(clock[1]);
    const minutes = Number(clock[2]);
    return hours <= 23 && minutes <= 59 ? hours * 60 + minutes : null;
  }

  const korean = /^(오전|오후)\s*(\d{1,2})시(?:\s*(\d{1,2})분)?$/.exec(label);
  if (!korean) return null;
  const hours = Number(korean[2]);
  const minutes = Number(korean[3] ?? 0);
  if (hours < 1 || hours > 12 || minutes > 59) return null;
  const periodOffset = korean[1] === "오후" ? 12 : 0;
  return ((hours % 12) + periodOffset) * 60 + minutes;
}

function getStopInsertionIndex(stops: readonly Stop[], time: string): number {
  const minutes = parseStopTimeMinutes(time);
  if (minutes === null) return stops.length;
  const index = stops.findIndex((stop) => {
    const stopMinutes = parseStopTimeMinutes(stop.time);
    return stopMinutes !== null && stopMinutes > minutes;
  });
  return index === -1 ? stops.length : index;
}

export function applyOps(trip: Trip, ops: Op[]): ApplyResult {
  let working = trip;
  let applied = 0;
  const warnings: string[] = [];
  const touchedDayIds = new Set<string>();
  const touchedStopIds = new Set<string>();

  for (const op of ops) {
    const dayIndex = "dayId" in op ? working.days.findIndex((d) => d.id === op.dayId) : -1;

    switch (op.op) {
      case "add_stop": {
        if (dayIndex < 0) break;
        const day = working.days[dayIndex];
        const index = op.index === undefined ? getStopInsertionIndex(day.stops, op.stop.time) : op.index;
        const stops = insertItem(day.stops, op.stop, index);
        const days = [...working.days];
        days[dayIndex] = { ...day, stops };
        working = { ...working, days };
        touchedDayIds.add(day.id);
        touchedStopIds.add(op.stop.id);
        applied += 1;
        break;
      }
      case "update_stop": {
        if (dayIndex < 0) break;
        const day = working.days[dayIndex];
        if (!day.stops.some((s) => s.id === op.stopId)) break;
        const days = [...working.days];
        days[dayIndex] = {
          ...day,
          stops: day.stops.map((s) => {
            if (s.id !== op.stopId) return s;
            const merged = { ...s, ...op.patch } as Stop & { lat?: number | null; lng?: number | null };
            if (merged.lat === null) delete merged.lat;
            if (merged.lng === null) delete merged.lng;
            return merged as Stop;
          }),
        };
        working = { ...working, days };
        touchedDayIds.add(day.id);
        touchedStopIds.add(op.stopId);
        applied += 1;
        break;
      }
      case "delete_stop": {
        if (dayIndex < 0) break;
        const day = working.days[dayIndex];
        if (!day.stops.some((s) => s.id === op.stopId)) break;
        const days = [...working.days];
        days[dayIndex] = { ...day, stops: day.stops.filter((s) => s.id !== op.stopId) };
        working = { ...working, days };
        touchedDayIds.add(day.id);
        touchedStopIds.add(op.stopId);
        applied += 1;
        break;
      }
      case "move_stop": {
        if (dayIndex < 0) break;
        const day = working.days[dayIndex];
        const from = day.stops.findIndex((s) => s.id === op.stopId);
        if (from < 0) break;
        const stops = [...day.stops];
        const [moved] = stops.splice(from, 1);
        const to = Math.min(Math.max(op.toIndex, 0), stops.length);
        stops.splice(to, 0, moved);
        const days = [...working.days];
        days[dayIndex] = { ...day, stops };
        working = { ...working, days };
        touchedDayIds.add(day.id);
        touchedStopIds.add(op.stopId);
        applied += 1;
        break;
      }
      case "add_day": {
        const days = [...working.days];
        const index = op.index === undefined ? days.length : Math.min(Math.max(op.index, 0), days.length);
        days.splice(index, 0, op.day);
        working = { ...working, days };
        touchedDayIds.add(op.day.id);
        applied += 1;
        break;
      }
      case "update_day": {
        if (dayIndex < 0) break;
        const days = [...working.days];
        days[dayIndex] = { ...working.days[dayIndex], ...op.patch };
        working = { ...working, days };
        touchedDayIds.add(op.dayId);
        applied += 1;
        break;
      }
      case "delete_day": {
        if (dayIndex < 0) break;
        if (working.days.length <= 1) {
          warnings.push("마지막 남은 날짜는 삭제하지 않았습니다.");
          break;
        }
        working = { ...working, days: working.days.filter((d) => d.id !== op.dayId) };
        touchedDayIds.add(op.dayId);
        applied += 1;
        break;
      }
      case "set_travel_mode": {
        if (dayIndex < 0) break;
        const days = [...working.days];
        days[dayIndex] = { ...working.days[dayIndex], travelMode: op.travelMode };
        working = { ...working, days };
        touchedDayIds.add(op.dayId);
        applied += 1;
        break;
      }
      case "set_theme": {
        working = { ...working, theme: op.theme };
        applied += 1;
        break;
      }
      case "set_hotel": {
        working = { ...working, hotel: { ...working.hotel, ...op.patch } };
        applied += 1;
        break;
      }
      case "set_trip": {
        working = applyTripMetaPatch(working, op.patch);
        applied += 1;
        break;
      }
      case "add_flight": {
        working = { ...working, flights: insertItem(working.flights, op.flight, op.index) };
        applied += 1;
        break;
      }
      case "update_flight": {
        const flights = updateItem(working.flights, op.flightId, op.patch);
        if (!flights) break;
        working = { ...working, flights };
        applied += 1;
        break;
      }
      case "delete_flight": {
        const flights = deleteItem(working.flights, op.flightId);
        if (!flights) break;
        working = { ...working, flights };
        applied += 1;
        break;
      }
      case "add_transport": {
        working = { ...working, transports: insertItem(working.transports, op.transport, op.index) };
        applied += 1;
        break;
      }
      case "update_transport": {
        const transports = updateItem(working.transports, op.transportId, op.patch, omitEmptyLinkUrl);
        if (!transports) break;
        working = { ...working, transports };
        applied += 1;
        break;
      }
      case "delete_transport": {
        const transports = deleteItem(working.transports, op.transportId);
        if (!transports) break;
        working = { ...working, transports };
        applied += 1;
        break;
      }
      case "add_tip": {
        working = { ...working, tips: insertItem(working.tips, op.tip, op.index) };
        applied += 1;
        break;
      }
      case "update_tip": {
        const tips = updateItem(working.tips, op.tipId, op.patch, omitEmptyLinkUrl);
        if (!tips) break;
        working = { ...working, tips };
        applied += 1;
        break;
      }
      case "delete_tip": {
        const tips = deleteItem(working.tips, op.tipId);
        if (!tips) break;
        working = { ...working, tips };
        applied += 1;
        break;
      }
      case "add_checklist_item": {
        working = { ...working, checklist: insertItem(working.checklist, op.item, op.index) };
        applied += 1;
        break;
      }
      case "update_checklist_item": {
        const checklist = updateItem(working.checklist, op.itemId, op.patch);
        if (!checklist) break;
        working = { ...working, checklist };
        applied += 1;
        break;
      }
      case "delete_checklist_item": {
        const checklist = deleteItem(working.checklist, op.itemId);
        if (!checklist) break;
        working = { ...working, checklist };
        applied += 1;
        break;
      }
    }
  }

  if (applied > 0) {
    working = { ...working, updatedAt: new Date().toISOString() };
  }

  return {
    trip: working,
    applied,
    warnings,
    touchedDayIds: [...touchedDayIds],
    touchedStopIds: [...touchedStopIds],
  };
}

export function coerceTrip(raw: unknown): Trip | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const rawDays = Array.isArray(s.days) ? s.days.slice(0, LIMITS.daysPerTrip) : [];
  const days: Day[] = [];
  rawDays.forEach((d, dayIndex) => {
    if (!d || typeof d !== "object") return;
    const ds = d as Record<string, unknown>;
    if (!isIsoDate(ds.date)) return;
    const rawStops = Array.isArray(ds.stops) ? ds.stops.slice(0, LIMITS.stopsPerDay) : [];
    const stops: Stop[] = [];
    rawStops.forEach((st, stopIndex) => {
      if (!st || typeof st !== "object") return;
      const ss = st as Record<string, unknown>;
      const name = requiredText(ss.name, LIMITS.name);
      if (!name) return;
      const stop: Stop = {
        id: requiredText(ss.id, 80) ?? `stop-${dayIndex + 1}-${stopIndex + 1}`,
        time: clearableText(ss.time, LIMITS.time) ?? "",
        name,
        category: requiredText(ss.category, LIMITS.category) ?? "일정",
        query: requiredText(ss.query, LIMITS.query) ?? name,
        note: clearableText(ss.note, LIMITS.note) ?? "",
        tags: stringList(ss.tags) ?? [],
      };
      const lat = coordinate(ss.lat, 90);
      const lng = coordinate(ss.lng, 180);
      if (lat !== undefined) stop.lat = lat;
      if (lng !== undefined) stop.lng = lng;
      if (ss.booked === true) stop.booked = true;
      if (ss.free === true) stop.free = true;
      stops.push(stop);
    });
    days.push({
      id: requiredText(ds.id, 80) ?? `day-${dayIndex + 1}`,
      date: ds.date,
      title: requiredText(ds.title, LIMITS.name) ?? `${monthDay(ds.date)} 일정`,
      summary: clearableText(ds.summary, LIMITS.note) ?? "",
      travelMode: travelMode(ds.travelMode) ?? "walking",
      stops,
    });
  });

  if (days.length === 0) return null;

  const h = (s.hotel && typeof s.hotel === "object" ? s.hotel : {}) as Record<string, unknown>;
  const hotelName = requiredText(h.name, LIMITS.name) ?? "숙소";
  const now = new Date().toISOString();

  const flights = coerceCollection(s.flights, LIMITS.flights, flightFrom);
  const transports = coerceCollection(s.transports, LIMITS.transports, transportFrom);
  const tips = coerceCollection(s.tips, LIMITS.tips, tipFrom);
  const checklist = coerceCollection(s.checklist, LIMITS.checklist, checklistItemFrom);
  const aiConstraints = stringList(
    s.aiConstraints,
    OP_LIMITS.aiConstraints,
    OP_LIMITS.aiConstraintChars,
  );

  return {
    id: requiredText(s.id, 80) ?? newId("trip"),
    title: requiredText(s.title, LIMITS.name) ?? "새 여행",
    destination: clearableText(s.destination, LIMITS.name) ?? "",
    eyebrow: clearableText(s.eyebrow, LIMITS.name) ?? "",
    startDate: isIsoDate(s.startDate) ? s.startDate : days[0].date,
    endDate: isIsoDate(s.endDate) ? s.endDate : days[days.length - 1].date,
    heroImage: safeHeroUrl(s.heroImage),
    theme: isThemeId(s.theme) ? s.theme : "airbnb",
    hotel: {
      name: hotelName,
      displayName: requiredText(h.displayName, LIMITS.name) ?? hotelName,
      query: requiredText(h.query, LIMITS.query) ?? hotelName,
      address: clearableText(h.address, LIMITS.query) || undefined,
      note: clearableText(h.note, LIMITS.note) || undefined,
      lat: coordinate(h.lat, 90),
      lng: coordinate(h.lng, 180),
    },
    days,
    ...(flights !== undefined ? { flights } : {}),
    ...(transports !== undefined ? { transports } : {}),
    ...(tips !== undefined ? { tips } : {}),
    ...(checklist !== undefined ? { checklist } : {}),
    ...(aiConstraints !== undefined ? { aiConstraints } : {}),
    visited: Array.isArray(s.visited) ? s.visited.filter((v): v is string => typeof v === "string") : [],
    version: typeof s.version === "number" && Number.isInteger(s.version) && s.version > 0 ? s.version : 1,
    createdAt: requiredText(s.createdAt, 40) ?? now,
    updatedAt: requiredText(s.updatedAt, 40) ?? now,
  };
}
