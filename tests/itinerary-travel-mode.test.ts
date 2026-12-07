import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ItineraryList } from "@/components/ItineraryList";
import type { Day, Hotel, TravelMode } from "@/lib/types";

const HOTEL: Hotel = {
  name: "삿포로 호텔",
  displayName: "삿포로 호텔",
  query: "Sapporo Hotel",
};

function makeDay(travelMode: TravelMode): Day {
  return {
    id: "day-1",
    date: "2026-12-17",
    title: "도착 및 체크인",
    summary: "",
    travelMode,
    stops: [
      {
        id: "stop-1",
        time: "15:00",
        name: "오도리 공원",
        category: "관광",
        query: "Odori Park",
        note: "",
        tags: [],
      },
    ],
  };
}

describe("ItineraryList travel mode trigger", () => {
  it("renders a Radix DropdownMenu button trigger instead of native <select> in editor mode", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [makeDay("transit")],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: null,
        visited: [],
        isEditor: true,
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onChangeTravelMode: () => {},
        onAddStop: () => {},
      }),
    );

    expect(markup).not.toContain("<select");
    expect(markup).toContain("day-tool-btn day-mode-trigger");
    expect(markup).toContain('aria-label="1일 이동 수단: 대중교통"');
    expect(markup).toContain(">대중교통<");
    expect(markup).toContain("<svg");
    expect(markup.indexOf("장소")).toBeLessThan(markup.indexOf("day-mode-trigger"));
    expect(markup.indexOf("day-mode-trigger")).toBeLessThan(markup.indexOf("오늘 경로"));
  });

  it("renders labels for walking and driving travel modes", () => {
    const walkingMarkup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [makeDay("walking")],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: null,
        visited: [],
        isEditor: true,
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onChangeTravelMode: () => {},
      }),
    );
    expect(walkingMarkup).toContain('aria-label="1일 이동 수단: 도보"');

    const drivingMarkup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [makeDay("driving")],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: null,
        visited: [],
        isEditor: true,
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onChangeTravelMode: () => {},
      }),
    );
    expect(drivingMarkup).toContain('aria-label="1일 이동 수단: 자동차"');
  });

  it("omits the travel mode trigger when not in editor mode", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ItineraryList, {
        days: [makeDay("transit")],
        hotel: HOTEL,
        activeDay: "all",
        selectedStop: null,
        visited: [],
        isEditor: false,
        onSelectStop: () => {},
        onToggleVisited: () => {},
        onChangeTravelMode: () => {},
      }),
    );

    expect(markup).not.toContain("day-mode-trigger");
    expect(markup).not.toContain("<select");
  });
});
