import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayRouteInlinePanel, ItineraryList } from "@/components/ItineraryList";
import { buildDayRouteModel } from "@/lib/dayRoute";
import type { Day, Hotel } from "@/lib/types";

const HOTEL: Hotel = {
  name: "Grand Hotel",
  displayName: "그랜드 호텔",
  query: "Grand Hotel",
  lat: 43.0695,
  lng: 141.3586,
};

const DAY: Day = {
  id: "d1",
  date: "2026-12-17",
  title: "도착",
  summary: "",
  travelMode: "transit",
  stops: [
    { id: "s1", time: "10:00", name: "공항", category: "공항", query: "CTS", lat: 42.7752, lng: 141.6923, note: "", tags: [] },
    { id: "s2", time: "14:00", name: "오도리 공원", category: "관광", query: "Odori", lat: 43.0611, lng: 141.3564, note: "", tags: [] },
  ],
};

describe("ItineraryList route badges and inline maps", () => {
  it("renders Manual order sequence badges matching stop order and mobile day-route toggle", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [DAY],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: { dayId: "d1", stopId: "s2" },
        visited: ["d1:s1"],
        isEditor: true,
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onAddStop: () => {},
        onExpandDayRoute: () => {},
      }),
    );

    expect(markup).toContain("stop-title-lead");
    expect(markup).toContain("stop-order-badge");
    expect(markup).toContain(">1<");
    expect(markup).toContain(">2<");
    expect(markup).toContain('<span class="stop-title-lead"><span class="stop-order-badge" aria-hidden="true">1</span><strong class="stop-name">공항</strong></span>');
    expect(markup).toContain("day-route-toggle");
    expect(markup).toContain("루트 지도");
    expect(markup).not.toContain("day-mode-trigger");
    expect(markup).not.toContain("<select");
    expect(markup).not.toContain("오늘 경로");
    expect(markup.indexOf("장소")).toBeLessThan(markup.indexOf("day-route-toggle"));
  });

  it("renders day-header-links with 루트 지도 toggle and omits travel mode and 오늘 경로 in read-only mode", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [DAY],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: null,
        visited: [],
        isEditor: false,
        onSelectStop: () => {},
        onToggleVisited: () => {},
      }),
    );

    expect(markup).toContain("day-header-links");
    expect(markup).toContain("day-route-toggle");
    expect(markup).toContain("루트 지도");
    expect(markup).not.toContain("day-mode-trigger");
    expect(markup).not.toContain("<select");
    expect(markup).not.toContain("오늘 경로");
  });

  it("keeps Manual order sequence badge numbers when filtered by category", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [DAY],
        hotel: HOTEL,
        activeDay: "all",
        activeCategories: ["관광"],
        selectedStop: null,
        visited: [],
        onSelectStop: () => {},
        onToggleVisited: () => {},
      }),
    );

    expect(markup).not.toContain("공항");
    expect(markup).toContain("오도리 공원");
    expect(markup).toContain('<span class="stop-order-badge" aria-hidden="true">2</span>');
  });

  it("renders single-place Google Maps iframe inside inline-map even when stop and day have coordinates", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [DAY],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: { dayId: "d1", stopId: "s2" },
        inlineMapStop: { dayId: "d1", stopId: "s2" },
        visited: [],
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onExpandDayRoute: () => {},
      }),
    );

    expect(markup).toContain("inline-map");
    expect(markup).toContain("<iframe");
    expect(markup).toContain("https://maps.google.com/maps?q=Odori");
    expect(markup).toContain("닫기");
    expect(markup).not.toContain("route-map__canvas");
    expect(markup).not.toContain("전체 루트 크게 보기");
    expect(markup).not.toContain("inline-map__actions");
    expect(markup).not.toContain("map-open-link");
    expect(markup).not.toContain("장소 열기");
    expect(markup).not.toContain("숙소에서 길찾기");
    expect(markup).not.toContain("오늘 경로");
    expect(markup).not.toContain("map-actions");
  });

  it("renders single-place Google Maps iframe inside inline-map when stop has no coordinates", () => {
    const noCoordDay: Day = {
      id: "d1",
      date: "2026-12-17",
      title: "무좌표",
      summary: "",
      travelMode: "walking",
      stops: [
        { id: "s1", time: "10:00", name: "미확인 장소", category: "관광", query: "Odori", note: "", tags: [] },
      ],
    };
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [noCoordDay],
        hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
        activeDay: "all",
        selectedStop: { dayId: "d1", stopId: "s1" },
        inlineMapStop: { dayId: "d1", stopId: "s1" },
        visited: [],
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onExpandDayRoute: () => {},
      }),
    );

    expect(markup).toContain("inline-map");
    expect(markup).toContain("<iframe");
    expect(markup).toContain("https://maps.google.com/maps?q=Odori");
    expect(markup).toContain("닫기");
    expect(markup).not.toContain("route-map__canvas");
    expect(markup).not.toContain("전체 루트 크게 보기");
    expect(markup).not.toContain("inline-map__actions");
    expect(markup).not.toContain("map-open-link");
    expect(markup).not.toContain("https://www.google.com/maps/search/");
    expect(markup).not.toContain("map-actions");
  });
});

describe("DayRouteInlinePanel", () => {
  it("renders inline-day canvas, route distance, controls, and missing-coord backfill for editors", () => {
    const dayWithMissing: Day = {
      ...DAY,
      stops: [
        ...DAY.stops,
        { id: "s3", time: "18:00", name: "미확인 식당", category: "식사", query: "Unknown", note: "", tags: [] },
      ],
    };
    const model = buildDayRouteModel({
      day: dayWithMissing,
      hotel: HOTEL,
      selectedStopId: "s2",
    });

    const markup = renderToStaticMarkup(
      React.createElement(DayRouteInlinePanel, {
        day: dayWithMissing,
        dayIndex: 0,
        model,
        selectedStopId: "s2",
        fitTrigger: 0,
        isEditor: true,
        geocodingDayId: null,
        onFitRoute: () => {},
        onSelectStop: () => {},
        onClose: () => {},
        onBackfillDayCoords: () => {},
        onExpandDayRoute: () => {},
      }),
    );

    expect(markup).toContain("day-route-inline");
    expect(markup).toContain("표시 2/3곳");
    expect(markup).toContain("직선");
    expect(markup).toContain("route-map__canvas is-inline-day");
    expect(markup).toContain("전체 맞춤");
    expect(markup).toContain("크게 보기");
    expect(markup).toContain('aria-label="1일 루트 지도 닫기"');
    expect(markup).toContain("닫기");
    expect(markup).toContain("위치 미확인 장소 1곳: 3. 미확인 식당");
    expect(markup).toContain("자동 찾기");
  });

  it("renders empty-coords message and hides editor backfill button in read-only mode", () => {
    const emptyDay: Day = {
      id: "d-empty",
      date: "2026-12-18",
      title: "빈 날",
      summary: "",
      travelMode: "walking",
      stops: [
        { id: "s9", time: "09:00", name: "미확인 장소", category: "관광", query: "X", note: "", tags: [] },
      ],
    };
    const model = buildDayRouteModel({
      day: emptyDay,
      hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
    });

    const markup = renderToStaticMarkup(
      React.createElement(DayRouteInlinePanel, {
        day: emptyDay,
        dayIndex: 1,
        model,
        hotelName: "호텔",
        selectedStopId: null,
        fitTrigger: 0,
        isEditor: false,
        geocodingDayId: null,
        onFitRoute: () => {},
        onSelectStop: () => {},
        onClose: () => {},
      }),
    );

    expect(markup).toContain("좌표가 등록된 장소가 없습니다.");
    expect(markup).not.toContain("route-map__canvas");
    expect(markup).not.toContain("전체 맞춤");
    expect(markup).toContain('aria-label="2일 루트 지도 닫기"');
    expect(markup).toContain("위치 미확인 장소 2곳: 1. 미확인 장소, 숙소(호텔)");
    expect(markup).not.toContain("자동 찾기");
  });
});
