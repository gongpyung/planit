import type { ToolListUnion } from "@google/genai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSystemPrompt, compactTrip } from "@/lib/ai/prompt";
import { buildGeminiTools, lookupPlace, searchNaver } from "@/lib/ai/tools";
import type { Trip } from "@/lib/types";

describe("AI research tools", () => {
  const prev = { ...process.env };
  afterEach(() => {
    process.env = { ...prev };
  });

  it("gracefully skips Naver search when keys are missing and cleans HTML when configured", async () => {
    delete process.env.NAVER_CLIENT_ID;
    delete process.env.NAVER_CLIENT_SECRET;
    const missing = await searchNaver({ query: "오타루 카페" });
    expect(missing.ok).toBe(false);
    expect(missing.items).toEqual([]);

    process.env.NAVER_CLIENT_ID = "id";
    process.env.NAVER_CLIENT_SECRET = "sec";
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              title: "<b>르타오</b> 본점 후기 &amp; 웨이팅",
              description: "치즈케이크가 <b>유명</b>합니다.",
              link: "https://blog.naver.com/test/1",
              postdate: "20261120",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const res = await searchNaver({ query: "르타오 본점", target: "blog", limit: 3 }, mockFetch as any);
    expect(res.ok).toBe(true);
    expect(res.items[0].title).toBe("르타오 본점 후기 & 웨이팅");
    expect(res.sources[0].provider).toBe("naver");
  });

  it("queries Google Places New with minimal FieldMask and normalizes PlaceCard", async () => {
    delete process.env.GOOGLE_PLACES_API_KEY;
    const missing = await lookupPlace({ query: "LeTAO Main Store Otaru" });
    expect(missing.ok).toBe(false);
    expect(missing.sources).toEqual([]);

    process.env.GOOGLE_PLACES_API_KEY = "places-key";
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          places: [
            {
              id: "plc-1",
              displayName: { text: "LeTAO Main Store" },
              formattedAddress: "7-16 Sakaimachi, Otaru",
              location: { latitude: 43.1916, longitude: 141.0079 },
              rating: 4.4,
              userRatingCount: 3200,
              regularOpeningHours: { weekdayDescriptions: ["Monday: 9:00 AM – 6:00 PM"] },
              googleMapsUri: "https://maps.google.com/?cid=1",
              businessStatus: "OPERATIONAL",
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const res = await lookupPlace({ query: "LeTAO Main Store Otaru", region: "JP" }, mockFetch as any);
    expect(res.ok).toBe(true);
    expect(res.place?.name).toBe("LeTAO Main Store");
    expect(res.place?.lat).toBe(43.1916);
    expect(mockFetch).toHaveBeenCalledWith(
      "https://places.googleapis.com/v1/places:searchText",
      expect.objectContaining({
        headers: expect.objectContaining({
          "X-Goog-Api-Key": "places-key",
          "X-Goog-FieldMask": expect.stringContaining("places.regularOpeningHours.weekdayDescriptions"),
        }),
      }),
    );
  });

  it("uses Gemini parameters (never input_schema) alongside googleSearch", () => {
    const tools = buildGeminiTools();
    const typedTools: ToolListUnion = tools;
    expect(typedTools).toHaveLength(2);
    expect(tools[0]).toHaveProperty("googleSearch");
    const decls = tools[1].functionDeclarations as Array<Record<string, unknown>>;
    expect(decls.map((d) => d.name)).toEqual([
      "search_naver",
      "lookup_place",
      "ask_user_clarification",
      "propose_itinerary_patch",
    ]);
    for (const d of decls) {
      expect(d).toHaveProperty("parameters");
      expect(d).not.toHaveProperty("input_schema");
    }

    const readOnlyTools = buildGeminiTools({ readOnly: true });
    expect(readOnlyTools[0]).toHaveProperty("googleSearch");
    const readOnlyDecls = readOnlyTools[1].functionDeclarations as Array<Record<string, unknown>>;
    expect(readOnlyDecls.map((d) => d.name)).toEqual([
      "search_naver",
      "lookup_place",
      "ask_user_clarification",
    ]);
  });

  it("exposes flights, transports, tips, and checklist ops and schemas in propose_itinerary_patch", () => {
    const tools = buildGeminiTools();
    const decls = tools[1].functionDeclarations as Array<Record<string, any>>;
    const patchTool = decls.find((d) => d.name === "propose_itinerary_patch");
    expect(patchTool).toBeDefined();

    const opItemProps = patchTool!.parameters.properties.ops.items.properties;
    const opDesc: string = opItemProps.op.description;
    for (const opName of [
      "add_flight",
      "update_flight",
      "delete_flight",
      "add_transport",
      "update_transport",
      "delete_transport",
      "add_tip",
      "update_tip",
      "delete_tip",
      "add_checklist_item",
      "update_checklist_item",
      "delete_checklist_item",
    ]) {
      expect(opDesc).toContain(opName);
    }

    for (const key of [
      "flightId",
      "transportId",
      "tipId",
      "itemId",
      "flight",
      "transport",
      "tip",
      "item",
    ]) {
      expect(opItemProps).toHaveProperty(key);
    }
  });

  it("compacts flights, transports, tips, and checklist within bounds and mentions them in prompt", () => {
    const sampleTrip: Trip = {
      id: "trip-collections",
      title: "Sapporo",
      destination: "Sapporo",
      eyebrow: "Winter",
      heroImage: "/hero.jpg",
      theme: "airbnb",
      visited: [],
      version: 1,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
      hotel: { name: "Hotel", displayName: "Hotel", query: "Hotel Sapporo" },
      days: [],
      flights: Array.from({ length: 25 }, (_, i) => ({
        id: `flight-${i}`,
        label: "가는 편",
        airline: "대한항공",
        flightNumber: `KE${700 + i}`,
        date: "2026-12-17",
        from: "ICN",
        to: "CTS",
        departTime: "08:00",
        arriveTime: "10:45",
      })),
      transports: Array.from({ length: 25 }, (_, i) => ({
        id: `transport-${i}`,
        title: `이동 정보 ${i}`,
        tags: ["교통"],
        details: [`상세 ${i}`],
      })),
      tips: Array.from({ length: 65 }, (_, i) => ({
        id: `tip-${i}`,
        category: "맛집",
        title: `팁 ${i}`,
        tone: "positive" as const,
        bullets: [`내용 ${i}`],
      })),
      checklist: Array.from({ length: 130 }, (_, i) => ({
        id: `check-${i}`,
        category: "서류",
        text: `준비물 ${i}`,
        essential: i === 0,
      })),
    };

    const compacted = compactTrip(sampleTrip) as Record<string, any>;
    expect(compacted.flights).toHaveLength(20);
    expect(compacted.transports).toHaveLength(20);
    expect(compacted.tips).toHaveLength(60);
    expect(compacted.checklist).toHaveLength(120);
    expect(compacted.flights[0].id).toBe("flight-0");
    expect(compacted.transports[0].id).toBe("transport-0");
    expect(compacted.tips[0].id).toBe("tip-0");
    expect(compacted.checklist[0].id).toBe("check-0");

    const prompt = buildSystemPrompt(sampleTrip, { naver: true, places: true }, new Date("2026-11-29T00:00:00Z"));
    expect(prompt).toContain("flights");
    expect(prompt).toContain("transports");
    expect(prompt).toContain("tips");
    expect(prompt).toContain("checklist");
    expect(prompt).toContain("flightId");
    expect(prompt).toContain("tipId");
    expect(prompt).toContain("itemId");
  });

  it("compacts trip within bounds and builds capability-aware system prompt", () => {
    const sampleTrip: Trip = {
      id: "trip-1",
      title: "T".repeat(150),
      destination: "Otaru",
      eyebrow: "Winter",
      heroImage: "/hero.jpg",
      theme: "airbnb",
      startDate: "2026-12-01",
      endDate: "2026-12-05",
      visited: [],
      version: 1,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
      hotel: {
        name: "Dormy Inn",
        displayName: "Dormy Inn Otaru",
        query: "Dormy Inn Otaru",
      },
      days: Array.from({ length: 65 }, (_, d) => ({
        id: `day-${d}`,
        date: "2026-12-01",
        title: `Day ${d}`,
        summary: "Walk",
        travelMode: "walking" as const,
        stops: Array.from({ length: 30 }, (_, s) => ({
          id: `stop-${d}-${s}`,
          time: "09:00",
          name: `Stop ${s}`,
          category: "카페",
          query: `Stop ${s} Otaru`,
          note: "N".repeat(250),
          tags: Array.from({ length: 12 }, (_, t) => `tag-${t}`),
        })),
      })),
    };

    const compacted = compactTrip(sampleTrip);
    expect(compacted.title).toHaveLength(120);
    expect(compacted.days).toHaveLength(60);
    expect(compacted.days[0].stops).toHaveLength(24);
    expect(compacted.days[0].stops[0].note).toHaveLength(200);
    expect(compacted.days[0].stops[0].tags).toHaveLength(10);
    expect(compacted.days[0].stops[0].booked).toBe(false);

    const promptEnabled = buildSystemPrompt(sampleTrip, { naver: true, places: true }, new Date("2026-11-29T00:00:00Z"));
    expect(promptEnabled).toContain("search_naver 우선");
    expect(promptEnabled).toContain("lookup_place로 검증");
    expect(promptEnabled).toContain("2026-11-29");
    expect(promptEnabled).toContain("임산부");
    expect(promptEnabled).toContain("날음식");
    expect(promptEnabled).toContain("온천");

    const promptFallback = buildSystemPrompt(sampleTrip, { naver: false, places: false }, new Date("2026-11-29T00:00:00Z"));
    expect(promptFallback).not.toContain("search_naver 우선");
    expect(promptFallback).toContain("google_search 사용");
    expect(promptFallback).toContain("google_search로 확인");

    const promptReadOnly = buildSystemPrompt(
      sampleTrip,
      { naver: true, places: true, readOnly: true },
      new Date("2026-12-01T00:00:00Z"),
    );
    expect(promptReadOnly).toContain("읽기 전용");
    expect(promptReadOnly).toContain("복제");
    expect(promptReadOnly).not.toContain("propose_itinerary_patch");
  });

  it("returns ok:false instead of throwing on fetch timeout or invalid JSON", async () => {
    process.env.NAVER_CLIENT_ID = "id";
    process.env.NAVER_CLIENT_SECRET = "sec";
    process.env.GOOGLE_PLACES_API_KEY = "places-key";

    const timeoutFetch = vi.fn().mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    const naverTimeout = await searchNaver({ query: "오타루" }, timeoutFetch as any);
    expect(naverTimeout).toMatchObject({ ok: false, items: [], sources: [] });
    expect(naverTimeout.note).toBeTruthy();

    const placesTimeout = await lookupPlace({ query: "Otaru" }, timeoutFetch as any);
    expect(placesTimeout).toMatchObject({ ok: false, sources: [] });
    expect(placesTimeout.note).toBeTruthy();

    const badJsonFetch = vi.fn().mockResolvedValue(new Response("not-json", { status: 200 }));
    const naverBadJson = await searchNaver({ query: "오타루" }, badJsonFetch as any);
    expect(naverBadJson).toMatchObject({ ok: false, items: [], sources: [] });

    const placesBadJson = await lookupPlace({ query: "Otaru" }, badJsonFetch as any);
    expect(placesBadJson).toMatchObject({ ok: false, sources: [] });
  });
});
