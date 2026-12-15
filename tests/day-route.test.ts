import { describe, expect, it } from "vitest";
import {
  buildDayRouteModel,
  formatRouteDistance,
  hasCoords,
  haversineMeters,
  resolveFocusedDay,
} from "@/lib/dayRoute";
import type { Day, Hotel } from "@/lib/types";

const HOTEL: Hotel = {
  name: "Grand Hotel",
  displayName: "그랜드 호텔",
  query: "Grand Hotel",
  lat: 43.0695,
  lng: 141.3586,
};

const SAMPLE_DAYS: Day[] = [
  {
    id: "d1",
    date: "2026-12-17",
    title: "1일차",
    summary: "",
    travelMode: "transit",
    stops: [
      { id: "s1", time: "09:00", name: "출발지", category: "이동", query: "A", lat: 43.0686, lng: 141.3508, note: "", tags: [] },
      { id: "s2", time: "11:00", name: "미확인 장소", category: "식사", query: "B", note: "", tags: [] },
      { id: "s3", time: "14:00", name: "같은 위치1", category: "관광", query: "C", lat: 43.0626, lng: 141.3535, note: "", tags: [] },
      { id: "s4", time: "15:00", name: "같은 위치2", category: "카페", query: "D", lat: 43.06261, lng: 141.35351, note: "", tags: [] },
    ],
  },
  {
    id: "d2",
    date: "2026-12-18",
    title: "2일차",
    summary: "",
    travelMode: "walking",
    stops: [
      { id: "s5", time: "10:00", name: "인천공항", category: "공항", query: "ICN", lat: 37.4602, lng: 126.4407, note: "", tags: [] },
    ],
  },
];

describe("dayRoute helpers", () => {
  it("validates finite coordinates within geographic bounds", () => {
    expect(hasCoords({ lat: 37.5, lng: 127.0 })).toBe(true);
    expect(hasCoords({ lat: 0, lng: 0 })).toBe(true);
    expect(hasCoords({ lat: 91, lng: 0 })).toBe(false);
    expect(hasCoords({ lat: Number.NaN, lng: 127 })).toBe(false);
    expect(hasCoords(null)).toBe(false);
  });

  it("computes haversine distance and formats meters/km", () => {
    const meters = haversineMeters(43.0686, 141.3508, 43.0626, 141.3535);
    expect(meters).toBeGreaterThan(600);
    expect(meters).toBeLessThan(800);
    expect(formatRouteDistance(420)).toBe("420m");
    expect(formatRouteDistance(1540)).toBe("1.5km");
  });

  it("resolves focused day respecting activeDay, preferredDayId, selectedDayId, and fallback", () => {
    expect(resolveFocusedDay(SAMPLE_DAYS, "d2", "d1", "d1")?.id).toBe("d2");
    expect(resolveFocusedDay(SAMPLE_DAYS, "all", "d2", "d1")?.id).toBe("d1");
    expect(resolveFocusedDay(SAMPLE_DAYS, "all", "d2", null)?.id).toBe("d2");
    expect(resolveFocusedDay(SAMPLE_DAYS, "all", null, "d2")?.id).toBe("d2");
    expect(resolveFocusedDay(SAMPLE_DAYS, "all", null, "missing")?.id).toBe("d1");
    expect(resolveFocusedDay([], "all", null, null)).toBeNull();
  });

  it("builds Day route preserving 1-based Manual order, missing stops, dimming, and co-located offsets", () => {
    const model = buildDayRouteModel({
      day: SAMPLE_DAYS[0],
      hotel: HOTEL,
      selectedStopId: "s3",
      visited: new Set(["d1:s1"]),
      activeCategories: new Set(["관광"]),
    });

    expect(model.pins.map((p) => [p.stopId, p.order])).toEqual([
      ["s1", 1],
      ["s3", 3],
      ["s4", 4],
    ]);
    expect(model.missingStops).toEqual([{ stopId: "s2", order: 2, name: "미확인 장소" }]);
    expect(model.pins[0]).toMatchObject({ isVisited: true, isDimmed: true, isActive: false });
    expect(model.pins[1]).toMatchObject({ isActive: true, isDimmed: false });
    expect(model.pins[2].offset).not.toEqual(model.pins[1].offset);
    expect(model.polyline).toHaveLength(3);
    expect(model.hotelPin).toEqual({
      name: "그랜드 호텔",
      lat: 43.0695,
      lng: 141.3586,
      offset: [0, 0],
    });
    expect(model.fitPoints).toHaveLength(4);
    expect(model.totalDistanceMeters).toBeGreaterThan(600);
  });

  it("offsets hotelPin by [-18, -10] when a plotted stop shares the hotel's coordinates", () => {
    const dayWithHotelStop: Day = {
      id: "d-hotel",
      date: "2026-12-17",
      title: "체크인",
      summary: "",
      travelMode: "walking",
      stops: [
        {
          id: "s-hotel",
          time: "15:00",
          name: "그랜드 호텔 체크인",
          category: "호텔",
          query: "Grand Hotel",
          lat: HOTEL.lat,
          lng: HOTEL.lng,
          note: "",
          tags: [],
        },
      ],
    };

    const colocatedModel = buildDayRouteModel({
      day: dayWithHotelStop,
      hotel: HOTEL,
    });
    expect(colocatedModel.hotelPin?.offset).toEqual([-18, -10]);

    const separateModel = buildDayRouteModel({
      day: SAMPLE_DAYS[0],
      hotel: HOTEL,
    });
    expect(separateModel.hotelPin?.offset).toEqual([0, 0]);
  });

  it("omits distant hotel (>100km) from fitPoints while keeping hotelPin visible", () => {
    const model = buildDayRouteModel({
      day: SAMPLE_DAYS[1],
      hotel: HOTEL,
    });
    expect(model.hotelPin).not.toBeNull();
    expect(model.fitPoints).toEqual([[37.4602, 126.4407]]);
  });

  it("handles null day and missing hotel coordinates gracefully", () => {
    const unlocatedHotel: Hotel = {
      name: "Unknown Hotel",
      displayName: "",
      query: "Unknown Hotel",
    };
    const model = buildDayRouteModel({
      day: null,
      hotel: unlocatedHotel,
    });
    expect(model).toEqual({
      dayId: null,
      pins: [],
      polyline: [],
      hotelPin: null,
      fitPoints: [],
      missingStops: [],
      missingHotel: true,
      totalDistanceMeters: 0,
    });
  });
});
