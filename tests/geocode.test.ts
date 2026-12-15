import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockIsEditorRequest } = vi.hoisted(() => ({
  mockIsEditorRequest: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  isEditorRequest: mockIsEditorRequest,
}));

import { POST as postGeocode } from "@/app/api/geocode/route";
import { buildGeocodeQuery, geocodeBatch, geocodeNominatim, geocodePlace } from "@/lib/geocode";
import { applyOps, normalizeOps } from "@/lib/ops";
import type { Trip } from "@/lib/types";

const BASE_TRIP: Trip = {
  id: "t1",
  title: "Test",
  destination: "삿포로",
  eyebrow: "",
  heroImage: "",
  theme: "airbnb",
  visited: [],
  version: 1,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  hotel: { name: "Hotel", displayName: "Hotel", query: "Hotel" },
  days: [
    {
      id: "d1",
      date: "2026-12-17",
      title: "Day 1",
      summary: "",
      travelMode: "walking",
      stops: [
        {
          id: "s1",
          time: "10:00",
          name: "Old Place",
          category: "관광",
          query: "Old Place",
          lat: 35.0,
          lng: 135.0,
          note: "",
          tags: [],
        },
      ],
    },
  ],
};

function makeGeocodeRequest(rawBody?: string | ReadableStream<Uint8Array>) {
  const init: RequestInit & { duplex?: "half" } = {
    method: "POST",
    headers: rawBody !== undefined ? { "content-type": "application/json" } : undefined,
    body: rawBody,
    ...(rawBody instanceof ReadableStream ? { duplex: "half" as const } : {}),
  };
  return new Request("http://localhost/api/geocode", init);
}

describe("hybrid geocoding & stale coordinate clearing", () => {
  const prevPlacesKey = process.env.GOOGLE_PLACES_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (prevPlacesKey === undefined) {
      delete process.env.GOOGLE_PLACES_API_KEY;
    } else {
      process.env.GOOGLE_PLACES_API_KEY = prevPlacesKey;
    }
  });

  it("appends destination when not already present in query", () => {
    expect(buildGeocodeQuery("오도리 공원", "삿포로")).toBe("오도리 공원 삿포로");
    expect(buildGeocodeQuery("오도리 공원", "삿포로, 일본")).toBe("오도리 공원 삿포로");
    expect(buildGeocodeQuery("Odori Park Sapporo", "Sapporo")).toBe("Odori Park Sapporo");
    expect(buildGeocodeQuery("   ", "삿포로")).toBe("");
  });

  it("uses Google Places first and falls back to Nominatim when Places key is absent or misses", async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const href = String(url);
      if (href.includes("places.googleapis.com")) {
        return new Response(
          JSON.stringify({ places: [{ location: { latitude: 43.0611, longitude: 141.3564 } }] }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify([{ lat: "43.1993", lon: "141.0018" }]),
        { status: 200 },
      );
    });

    const placesRes = await geocodePlace(
      { id: "s1", query: "Odori Park" },
      { fetchImpl: fetchMock as unknown as typeof fetch, placesKey: "test-key" },
    );
    expect(placesRes).toEqual({ id: "s1", lat: 43.0611, lng: 141.3564, source: "places" });

    const nomRes = await geocodePlace(
      { id: "s2", query: "Otaru Canal" },
      { fetchImpl: fetchMock as unknown as typeof fetch, placesKey: "" },
    );
    expect(nomRes).toEqual({ id: "s2", lat: 43.1993, lng: 141.0018, source: "nominatim" });
  });

  it("falls back to Nominatim when Google Places returns no results or fails", async () => {
    const fetchMock = vi.fn(async (url: string | URL) => {
      const href = String(url);
      if (href.includes("places.googleapis.com")) {
        return new Response(JSON.stringify({ places: [] }), { status: 200 });
      }
      return new Response(JSON.stringify([{ lat: "43.0611", lon: "141.3564" }]), { status: 200 });
    });

    const res = await geocodePlace(
      { id: "s1", query: "Odori Park", destination: "Sapporo" },
      { fetchImpl: fetchMock as unknown as typeof fetch, placesKey: "test-key" },
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ id: "s1", lat: 43.0611, lng: 141.3564, source: "nominatim" });
  });

  it("rejects empty or out-of-range Nominatim coordinates", async () => {
    const emptyFetch = vi.fn(async () =>
      new Response(JSON.stringify([{ lat: "", lon: "" }]), { status: 200 }),
    );
    expect(await geocodeNominatim("Odori", emptyFetch as unknown as typeof fetch)).toBeNull();

    const outOfRangeFetch = vi.fn(async () =>
      new Response(JSON.stringify([{ lat: "95.0", lon: "141.0" }]), { status: 200 }),
    );
    expect(await geocodeNominatim("Odori", outOfRangeFetch as unknown as typeof fetch)).toBeNull();
  });

  it("deduplicates identical queries within geocodeBatch", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify([{ lat: "43.0686", lon: "141.3508" }]), { status: 200 }),
    );
    const results = await geocodeBatch(
      [
        { id: "a", query: "Sapporo Station" },
        { id: "b", query: "sapporo   station" },
      ],
      { fetchImpl: fetchMock as unknown as typeof fetch, placesKey: "" },
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results).toEqual([
      { id: "a", lat: 43.0686, lng: 141.3508, source: "nominatim" },
      { id: "b", lat: 43.0686, lng: 141.3508, source: "nominatim" },
    ]);
  });

  it("returns null coords without throwing when both providers miss or abort", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();

    const results = await geocodeBatch(
      [{ id: "a", query: "Odori" }],
      { fetchImpl: fetchMock as unknown as typeof fetch, placesKey: "test-key", signal: controller.signal },
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(results).toEqual([{ id: "a", lat: null, lng: null }]);
  });

  it("clears stale stop lat/lng when update_stop passes null via applyOps and normalizeOps", () => {
    const { ops, dropped } = normalizeOps(
      [{ op: "update_stop", dayId: "d1", stopId: "s1", patch: { query: "New Unknown", lat: null, lng: null } }],
      BASE_TRIP,
    );
    expect(dropped).toEqual([]);
    expect(ops).toEqual([
      { op: "update_stop", dayId: "d1", stopId: "s1", patch: { query: "New Unknown", lat: null, lng: null } },
    ]);

    const applied = applyOps(BASE_TRIP, ops);
    expect(applied.applied).toBe(1);
    const updated = applied.trip.days[0].stops[0];
    expect(updated.query).toBe("New Unknown");
    expect(updated.lat).toBeUndefined();
    expect(updated.lng).toBeUndefined();
    expect("lat" in updated).toBe(false);
    expect("lng" in updated).toBe(false);

    const clearOnly = normalizeOps(
      [{ op: "update_stop", dayId: "d1", stopId: "s1", patch: { lat: null, lng: null } }],
      BASE_TRIP,
    );
    expect(clearOnly.ops).toHaveLength(1);
    const clearedStop = applyOps(BASE_TRIP, clearOnly.ops).trip.days[0].stops[0];
    expect("lat" in clearedStop).toBe(false);
    expect("lng" in clearedStop).toBe(false);
  });

  describe("POST /api/geocode", () => {
    it("returns 401 when unauthenticated", async () => {
      mockIsEditorRequest.mockResolvedValue(false);
      const res = await postGeocode(makeGeocodeRequest(JSON.stringify({ items: [{ id: "s1", query: "Odori" }] })));
      expect(res.status).toBe(401);
    });

    it("returns 400 on malformed JSON or missing items array", async () => {
      mockIsEditorRequest.mockResolvedValue(true);
      expect((await postGeocode(makeGeocodeRequest("{bad-json"))).status).toBe(400);
      expect((await postGeocode(makeGeocodeRequest("[]"))).status).toBe(400);
      expect((await postGeocode(makeGeocodeRequest(JSON.stringify({ items: "bad" })))).status).toBe(400);
    });

    it("returns 413 when request body exceeds 16KB", async () => {
      mockIsEditorRequest.mockResolvedValue(true);
      const huge = JSON.stringify({ items: [{ id: "s1", query: "a".repeat(17_000) }] });
      const res = await postGeocode(makeGeocodeRequest(huge));
      expect(res.status).toBe(413);
    });

    it("geocodes up to 20 valid items and returns normalized results", async () => {
      mockIsEditorRequest.mockResolvedValue(true);
      delete process.env.GOOGLE_PLACES_API_KEY;
      const fetchMock = vi.fn(async () =>
        new Response(JSON.stringify([{ lat: "43.0611", lon: "141.3564" }]), { status: 200 }),
      );
      vi.stubGlobal("fetch", fetchMock);

      const items = [
        ...Array.from({ length: 22 }, (_, i) => ({
          id: `s${i}`,
          query: `Place ${i}`,
          destination: "삿포로",
        })),
        { id: "", query: "Missing ID" },
        { id: "missing-q", query: "   " },
      ];
      const res = await postGeocode(makeGeocodeRequest(JSON.stringify({ items })));
      expect(res.status).toBe(200);
      const data = (await res.json()) as { results: Array<{ id: string; lat: number | null; lng: number | null }> };
      expect(data.results).toHaveLength(20);
      expect(data.results[0]).toMatchObject({ id: "s0", lat: 43.0611, lng: 141.3564, source: "nominatim" });
      expect(data.results[19]).toMatchObject({ id: "s19", lat: 43.0611, lng: 141.3564, source: "nominatim" });
    });
  });
});
