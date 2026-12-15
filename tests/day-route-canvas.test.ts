import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DayRouteMapCanvas } from "@/components/DayRouteMapCanvas";
import { buildDayRouteModel } from "@/lib/dayRoute";

describe("DayRouteMapCanvas", () => {
  it("renders SSR-safe map container without throwing on Node", () => {
    const model = buildDayRouteModel({
      day: {
        id: "d1",
        date: "2026-12-17",
        title: "Day 1",
        summary: "",
        travelMode: "walking",
        stops: [
          {
            id: "s1",
            time: "10:00",
            name: "Odori",
            category: "관광",
            query: "Odori",
            lat: 43.0611,
            lng: 141.3564,
            note: "",
            tags: [],
          },
        ],
      },
      hotel: { name: "Hotel", displayName: "호텔", query: "Hotel", lat: 43.0695, lng: 141.3586 },
      selectedStopId: "s1",
    });

    const markup = renderToStaticMarkup(
      React.createElement(DayRouteMapCanvas, {
        model,
        selectedStopId: "s1",
        variant: "panel",
        onSelectStop: () => {},
      }),
    );

    expect(markup).toContain("route-map__canvas");
    expect(markup).toContain("is-panel");
  });

  it("renders variant classes for inline-day, inline-stop, and modal", () => {
    const model = buildDayRouteModel({
      day: {
        id: "d1",
        date: "2026-12-17",
        title: "Day 1",
        summary: "",
        travelMode: "walking",
        stops: [],
      },
      hotel: { name: "Hotel", displayName: "호텔", query: "Hotel" },
    });

    for (const variant of ["inline-day", "inline-stop", "modal"] as const) {
      const markup = renderToStaticMarkup(
        React.createElement(DayRouteMapCanvas, {
          model,
          variant,
          onSelectStop: () => {},
        }),
      );
      expect(markup).toContain("route-map__canvas");
      expect(markup).toContain(`is-${variant}`);
    }
  });
});
