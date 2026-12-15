import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SharedTripClient } from "@/components/SharedTripClient";
import {
  buildStopSaveGeocodePlan,
  normalizeStopFormValues,
  requestGeocodeBatch,
  requestGeocodeBatchDetailed,
} from "@/lib/stopOrder";
import type { Stop, Trip } from "@/lib/types";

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

describe("stop save geocoding helpers", () => {
  const existing: Stop = {
    id: "s1",
    time: "10:00",
    name: "오도리 공원",
    category: "관광",
    query: "Odori Park",
    lat: 43.0611,
    lng: 141.3564,
    note: "",
    tags: [],
  };

  it("requests geocoding on add and skips when query unchanged & coordinates exist on edit", () => {
    const values = normalizeStopFormValues({
      time: "10:00",
      name: "오도리 공원",
      category: "관광",
      query: "Odori Park",
      note: "",
      tagsInput: "",
      booked: false,
      free: false,
    });

    expect(buildStopSaveGeocodePlan({ mode: "add", values, destination: "삿포로" })).toEqual({
      shouldGeocode: true,
      queryChanged: false,
      item: { id: "draft", query: "Odori Park", destination: "삿포로" },
    });

    expect(
      buildStopSaveGeocodePlan({ mode: "edit", original: existing, values, destination: "삿포로" }),
    ).toEqual({
      shouldGeocode: false,
      queryChanged: false,
      item: null,
    });
  });

  it("flags queryChanged on edit when query or name changes so failed lookups clear stale coordinates", () => {
    const changed = normalizeStopFormValues({
      time: "10:00",
      name: "새 장소",
      category: "관광",
      query: "New Unknown Place",
      note: "",
      tagsInput: "",
      booked: false,
      free: false,
    });

    expect(
      buildStopSaveGeocodePlan({ mode: "edit", original: existing, values: changed, destination: "삿포로" }),
    ).toEqual({
      shouldGeocode: true,
      queryChanged: true,
      item: { id: "s1", query: "New Unknown Place", destination: "삿포로" },
    });
  });

  it("requests geocoding without queryChanged on edit when coordinates are missing", () => {
    const missingCoordsStop: Stop = {
      id: "s2",
      time: "12:00",
      name: "스스키노",
      category: "식사",
      query: "Susukino",
      note: "",
      tags: [],
    };
    const values = normalizeStopFormValues({
      time: "12:30",
      name: "스스키노",
      category: "식사",
      query: "Susukino",
      note: "라멘",
      tagsInput: "",
      booked: false,
      free: false,
    });

    expect(
      buildStopSaveGeocodePlan({
        mode: "edit",
        original: missingCoordsStop,
        values,
        destination: "삿포로",
      }),
    ).toEqual({
      shouldGeocode: true,
      queryChanged: false,
      item: { id: "s2", query: "Susukino", destination: "삿포로" },
    });
  });

  it("parses POST /api/geocode response safely and returns empty array on failure", async () => {
    const okFetch = vi.fn(async () =>
      new Response(JSON.stringify({ results: [{ id: "s1", lat: 43.06, lng: 141.35 }] }), { status: 200 }),
    );
    expect(await requestGeocodeBatch([{ id: "s1", query: "Odori" }], okFetch as unknown as typeof fetch)).toEqual([
      { id: "s1", lat: 43.06, lng: 141.35 },
    ]);

    const failFetch = vi.fn(async () => new Response("error", { status: 500 }));
    expect(await requestGeocodeBatch([{ id: "s1", query: "Odori" }], failFetch as unknown as typeof fetch)).toEqual([]);

    const throwFetch = vi.fn(async () => {
      throw new Error("network");
    });
    expect(await requestGeocodeBatch([{ id: "s1", query: "Odori" }], throwFetch as unknown as typeof fetch)).toEqual([]);

    expect(await requestGeocodeBatch([], okFetch as unknown as typeof fetch)).toEqual([]);
  });

  it("chunks >20 items in requestGeocodeBatchDetailed and surfaces 401/HTTP/network errors", async () => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      id: `s${i + 1}`,
      query: `Place ${i + 1}`,
      destination: "삿포로",
    }));

    const chunkedFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body ?? "{}")) as {
        items: Array<{ id: string }>;
      };
      return new Response(
        JSON.stringify({
          results: payload.items.map((item, idx) => ({
            id: item.id,
            lat: 43 + idx * 0.001,
            lng: 141 + idx * 0.001,
          })),
        }),
        { status: 200 },
      );
    });

    const chunked = await requestGeocodeBatchDetailed(items, chunkedFetch as unknown as typeof fetch);
    expect(chunked.ok).toBe(true);
    expect(chunked.status).toBe(200);
    expect(chunked.results).toHaveLength(25);
    expect(chunked.results[0].id).toBe("s1");
    expect(chunked.results[24].id).toBe("s25");
    expect(chunkedFetch).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(chunkedFetch.mock.calls[0][1]?.body)).items).toHaveLength(20);
    expect(JSON.parse(String(chunkedFetch.mock.calls[1][1]?.body)).items).toHaveLength(5);

    const unauthorizedFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: "편집 세션이 필요합니다." }), { status: 401 }),
    );
    expect(
      await requestGeocodeBatchDetailed(items, unauthorizedFetch as unknown as typeof fetch),
    ).toEqual({
      ok: false,
      status: 401,
      results: [],
      error: "편집 세션이 필요합니다.",
    });
    expect(unauthorizedFetch).toHaveBeenCalledTimes(1);

    const serverErrFetch = vi.fn(async () => new Response("Internal Error", { status: 500 }));
    expect(
      await requestGeocodeBatchDetailed([{ id: "s1", query: "Odori" }], serverErrFetch as unknown as typeof fetch),
    ).toEqual({
      ok: false,
      status: 500,
      results: [],
    });

    const networkErrFetch = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(
      await requestGeocodeBatchDetailed([{ id: "s1", query: "Odori" }], networkErrFetch as unknown as typeof fetch),
    ).toEqual({
      ok: false,
      status: 0,
      results: [],
    });

    const emptyFetch = vi.fn();
    expect(await requestGeocodeBatchDetailed([], emptyFetch as unknown as typeof fetch)).toEqual({
      ok: true,
      status: 200,
      results: [],
    });
    expect(emptyFetch).not.toHaveBeenCalled();
  });
});

describe("SharedTripClient Day route wiring", () => {
  it("passes trip days, Day route modal controls, and read-only mode to MapPanel and ItineraryList", () => {
    const sharedTrip: Trip = {
      id: "shared-1",
      title: "삿포로",
      destination: "삿포로",
      eyebrow: "1월 1일 - 2일",
      startDate: "2020-01-01",
      endDate: "2020-01-02",
      heroImage: "",
      theme: "airbnb",
      visited: [],
      version: 1,
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z",
      hotel: {
        name: "Grand Hotel",
        displayName: "그랜드 호텔",
        query: "Grand Hotel",
        lat: 43.0695,
        lng: 141.3586,
      },
      days: [
        {
          id: "d1",
          date: "2020-01-01",
          title: "첫날",
          summary: "",
          travelMode: "walking",
          stops: [
            {
              id: "s1",
              time: "10:00",
              name: "오도리 공원",
              category: "관광",
              query: "Odori Park",
              lat: 43.0611,
              lng: 141.3564,
              note: "",
              tags: [],
            },
            {
              id: "s2",
              time: "12:00",
              name: "미확인 장소",
              category: "식사",
              query: "Unknown",
              note: "",
              tags: [],
            },
          ],
        },
        {
          id: "d2",
          date: "2020-01-02",
          title: "둘째날",
          summary: "",
          travelMode: "walking",
          stops: [],
        },
      ],
    };

    const markup = renderToStaticMarkup(
      React.createElement(SharedTripClient, { initialTrip: sharedTrip }),
    );

    expect(markup).toContain("map-day-pills");
    expect(markup).toContain("크게 보기");
    expect(markup).toContain("route-map__canvas");
    expect(markup).toContain("위치 미확인 장소 1곳");
    expect(markup).not.toContain("자동 찾기");
  });
});
