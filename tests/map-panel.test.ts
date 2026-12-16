import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DayRouteModal } from "@/components/DayRouteModal";
import { MapPanel } from "@/components/MapPanel";
import type { Day, Hotel } from "@/lib/types";

vi.mock("radix-ui", async (importOriginal) => {
  const actual = await importOriginal<typeof import("radix-ui")>();
  return {
    ...actual,
    Dialog: {
      ...actual.Dialog,
      Portal: ({ children }: { children: React.ReactNode }) => children,
    },
  };
});

const HOTEL: Hotel = {
  name: "Grand Hotel",
  displayName: "그랜드 호텔",
  query: "Grand Hotel",
  lat: 43.0695,
  lng: 141.3586,
};

const DAYS: Day[] = [
  {
    id: "d1",
    date: "2026-12-17",
    title: "도착",
    summary: "",
    travelMode: "transit",
    stops: [
      { id: "s1", time: "15:00", name: "오도리 공원", category: "관광", query: "Odori", lat: 43.0611, lng: 141.3564, note: "", tags: [] },
      { id: "s2", time: "17:00", name: "미확인 맛집", category: "식사", query: "Unknown", note: "", tags: [] },
    ],
  },
  {
    id: "d2",
    date: "2026-12-18",
    title: "둘째날",
    summary: "둘째날 요약",
    travelMode: "walking",
    stops: [],
  },
];

describe("MapPanel", () => {
  it("renders day pills in 전체 mode, toolbar actions, missing-coord banner, and editor backfill button", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: DAYS,
        hotel: HOTEL,
        activeDay: "all",
        visited: [],
        isEditor: true,
        onSelectStop: () => {},
        onBackfillDayCoords: () => {},
        onExpandMap: () => {},
      }),
    );

    expect(markup).toContain("map-day-pills");
    expect(markup).toContain("1일");
    expect(markup).toContain("2일");
    expect(markup).toContain("전체 맞춤");
    expect(markup).toContain("크게 보기");
    expect(markup).toContain("위치 미확인 장소 1곳");
    expect(markup).toContain("자동 찾기");
    expect(markup).not.toContain("map-open-link");
    expect(markup).not.toContain("Google Maps");
    expect(markup).not.toContain("<iframe");
  });

  it("hides editor backfill button in read-only mode", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: DAYS,
        hotel: HOTEL,
        activeDay: "all",
        visited: [],
        isEditor: false,
        onSelectStop: () => {},
      }),
    );

    expect(markup).toContain("위치 미확인 장소 1곳");
    expect(markup).not.toContain("자동 찾기");
  });

  it("renders single-place Google iframe and 전체 지도 switch button when a stop is selected even if day has zero coordinates", () => {
    const noCoordDays: Day[] = [
      {
        id: "d1",
        date: "2026-12-17",
        title: "무좌표",
        summary: "",
        travelMode: "walking",
        stops: [{ id: "s1", time: "10:00", name: "미확인 장소", category: "관광", query: "Odori", note: "", tags: [] }],
      },
    ];
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: noCoordDays,
        hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
        activeDay: "d1",
        day: noCoordDays[0],
        stop: noCoordDays[0].stops[0],
        visited: [],
        onSelectStop: () => {},
      }),
    );

    expect(markup).toContain("<iframe");
    expect(markup).toContain("https://maps.google.com/maps?q=Odori");
    expect(markup).toContain("전체 지도");
    expect(markup).not.toContain("map-open-link");
    expect(markup).not.toContain("map-actions");
    expect(markup).not.toContain("route-map__canvas");
  });

  it("hides day pills when activeDay locks to a specific day", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: DAYS,
        hotel: HOTEL,
        activeDay: "d2",
        visited: [],
        onExpandMap: () => {},
      }),
    );

    expect(markup).not.toContain("map-day-pills");
    expect(markup).toContain("2일 전체 지도");
    expect(markup).toContain("둘째날 요약");
    expect(markup).toContain("route-map__canvas");
  });

  it("renders selected stop single-place Google iframe even when day and stop have coordinates", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: DAYS,
        hotel: HOTEL,
        activeDay: "all",
        day: DAYS[0],
        stop: DAYS[0].stops[0],
        visited: [],
        onSelectStop: () => {},
        onExpandMap: () => {},
      }),
    );

    expect(markup).toContain("오도리 공원");
    expect(markup).toContain("<iframe");
    expect(markup).toContain("https://maps.google.com/maps?q=Odori");
    expect(markup).toContain("전체 지도");
    expect(markup).not.toContain("route-map__canvas");
    expect(markup).not.toContain("map-day-pills");
    expect(markup).not.toContain("전체 맞춤");
    expect(markup).not.toContain("크게 보기");
    expect(markup).not.toContain("위치 미확인 장소");
    expect(markup).not.toContain("map-open-link");
    expect(markup).not.toContain("장소 열기");
    expect(markup).not.toContain("숙소에서 길찾기");
    expect(markup).not.toContain("오늘 경로");
    expect(markup).not.toContain("map-actions");
  });

  it("renders unlocated stop's own Google iframe even when other stops in the same day have coordinates", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: DAYS,
        hotel: HOTEL,
        activeDay: "all",
        day: DAYS[0],
        stop: DAYS[0].stops[1],
        visited: [],
        onSelectStop: () => {},
      }),
    );

    expect(markup).toContain("미확인 맛집");
    expect(markup).toContain("<iframe");
    expect(markup).toContain("https://maps.google.com/maps?q=Unknown");
    expect(markup).toContain("전체 지도");
    expect(markup).not.toContain("route-map__canvas");
  });

  it("supports legacy caller props without days and renders empty state when no coordinates exist", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
        day: null,
        stop: null,
      }),
    );

    expect(markup).toContain("좌표가 등록된 장소를 추가하면 전체 지도가 표시됩니다.");
    expect(markup).not.toContain("<iframe");
  });
});

describe("DayRouteModal", () => {
  it("renders modal-panel--map, day pills, modal canvas, missing banner, and selected stop details", () => {
    const markup = renderToStaticMarkup(
      React.createElement(DayRouteModal, {
        open: true,
        days: DAYS,
        hotel: HOTEL,
        focusedDayId: "d1",
        selectedStopId: "s1",
        visited: [],
        isEditor: true,
        geocodingDayId: "d1",
        onClose: () => {},
        onSelectFocusedDay: () => {},
        onSelectStop: () => {},
        onBackfillDayCoords: () => {},
      }),
    );

    expect(markup).toContain("modal-panel modal-panel--map");
    expect(markup).toContain("1일 전체 지도 · 12/17 (목)");
    expect(markup).toContain("map-day-pills");
    expect(markup).toContain("전체 맞춤");
    expect(markup).toContain("route-map__btn map-open-link");
    expect(markup).toContain("Google Maps");
    expect(markup).toContain("https://www.google.com/maps/search/?api=1&amp;query=Odori");
    expect(markup).toContain("route-map__canvas is-modal");
    expect(markup).toContain("위치 미확인 장소 1곳");
    expect(markup).toContain("찾는 중...");
    expect(markup).not.toContain("오늘 경로");
    expect(markup).not.toContain("장소 열기");
    expect(markup).not.toContain("숙소에서 길찾기");
    expect(markup).not.toContain("map-actions");
    const detailsStart = markup.indexOf('<div class="map-details">');
    expect(detailsStart).toBeGreaterThan(-1);
    const detailsMarkup = markup.slice(detailsStart);
    expect(detailsMarkup).toContain('<h3 class="map-details__title">오도리 공원</h3>');
    expect(detailsMarkup).toContain("12/17 (목) · 관광");
  });

  it("omits Google Maps external link in DayRouteModal when no stop is selected", () => {
    const markup = renderToStaticMarkup(
      React.createElement(DayRouteModal, {
        open: true,
        days: DAYS,
        hotel: HOTEL,
        focusedDayId: "d1",
        visited: [],
        onClose: () => {},
        onSelectStop: () => {},
      }),
    );

    expect(markup).not.toContain("map-open-link");
    expect(markup).not.toContain("오늘 경로");
  });

  it("surfaces missing hotel coordinates in MissingCoordsBanner even when all stops have coordinates", () => {
    const allStopCoordsDays: Day[] = [
      {
        id: "d1",
        date: "2026-12-17",
        title: "도착",
        summary: "",
        travelMode: "transit",
        stops: [DAYS[0].stops[0]],
      },
    ];
    const unlocatedHotel: Hotel = {
      name: "Grand Hotel",
      displayName: "그랜드 호텔",
      query: "Grand Hotel",
    };

    const panelMarkup = renderToStaticMarkup(
      React.createElement(MapPanel, {
        days: allStopCoordsDays,
        hotel: unlocatedHotel,
        activeDay: "d1",
        visited: [],
        isEditor: true,
        onBackfillDayCoords: () => {},
      }),
    );
    expect(panelMarkup).toContain("위치 미확인 장소 1곳: 숙소(그랜드 호텔)");
    expect(panelMarkup).toContain("자동 찾기");

    const modalMarkup = renderToStaticMarkup(
      React.createElement(DayRouteModal, {
        open: true,
        days: allStopCoordsDays,
        hotel: unlocatedHotel,
        focusedDayId: "d1",
        visited: [],
        isEditor: true,
        onClose: () => {},
        onSelectStop: () => {},
        onBackfillDayCoords: () => {},
      }),
    );
    expect(modalMarkup).toContain("위치 미확인 장소 1곳: 숙소(그랜드 호텔)");
    expect(modalMarkup).toContain("자동 찾기");
  });

  it("renders subtitle when single day and empty state when zero coordinates exist", () => {
    const emptyDay: Day = {
      id: "d-empty",
      date: "2026-12-19",
      title: "빈 날",
      summary: "",
      travelMode: "walking",
      stops: [{ id: "s9", time: "09:00", name: "미확인", category: "관광", query: "X", note: "", tags: [] }],
    };
    const markup = renderToStaticMarkup(
      React.createElement(DayRouteModal, {
        open: true,
        days: [emptyDay],
        hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
        focusedDayId: "d-empty",
        visited: [],
        isEditor: false,
        onClose: () => {},
        onSelectStop: () => {},
      }),
    );

    expect(markup).not.toContain("map-day-pills");
    expect(markup).toContain("장소 0/1곳");
    expect(markup).toContain("위치 미확인 장소 2곳: 1. 미확인, 숙소(호텔)");
    expect(markup).toContain("좌표가 등록된 장소를 추가하면 전체 지도가 표시됩니다.");
    expect(markup).not.toContain("route-map__canvas");
    expect(markup).not.toContain("자동 찾기");
  });
});
