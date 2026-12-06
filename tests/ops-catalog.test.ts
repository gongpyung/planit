import { Type } from "@google/genai";
import { describe, expect, it } from "vitest";
import { normalizeOps, OP_LIMITS } from "@/lib/ops";
import { buildPatchToolDeclaration } from "@/lib/ai/tools";
import {
  describeOp,
  OP_NAMES,
  summarizeOpsNotice,
} from "@/lib/ops-catalog";
import type { Op, Trip } from "@/lib/types";

const sampleTrip: Trip = {
  id: "trip-1",
  title: "삿포로",
  destination: "삿포로",
  eyebrow: "12월 17일 - 18일",
  startDate: "2026-12-17",
  endDate: "2026-12-18",
  heroImage: "",
  theme: "airbnb",
  visited: [],
  version: 1,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  hotel: { name: "Granbell", displayName: "그랑벨", query: "Granbell Sapporo" },
  days: [
    {
      id: "d1",
      date: "2026-12-17",
      title: "1일차",
      summary: "",
      travelMode: "transit",
      stops: [
        {
          id: "s1",
          time: "19:00",
          name: "다루마",
          category: "식당",
          query: "Daruma",
          note: "",
          tags: [],
        },
      ],
    },
  ],
  flights: [
    {
      id: "f1",
      label: "가는 편",
      airline: "대한항공",
      flightNumber: "KE765",
      date: "2026-12-17",
      from: "ICN",
      to: "CTS",
      departTime: "10:05",
      arriveTime: "12:50",
    },
  ],
  transports: [{ id: "tr1", title: "공항 쾌속", tags: [], details: [] }],
  tips: [{ id: "tp1", category: "맛집", title: "웨이팅 팁", bullets: ["오픈런"] }],
  checklist: [{ id: "ck1", category: "의류", text: "방한부츠" }],
};

function assertObjectSchemasHaveProperties(schema: unknown, path = "parameters") {
  if (!schema || typeof schema !== "object") return;
  const node = schema as Record<string, unknown>;
  if (node.type === Type.OBJECT) {
    const props = node.properties as Record<string, unknown> | undefined;
    expect(props && typeof props === "object" ? Object.keys(props).length : 0, `${path} must have non-empty properties`).toBeGreaterThan(0);
  }
  if (node.properties && typeof node.properties === "object") {
    for (const [key, child] of Object.entries(node.properties as Record<string, unknown>)) {
      assertObjectSchemasHaveProperties(child, `${path}.properties.${key}`);
    }
  }
  if (node.items) {
    assertObjectSchemasHaveProperties(node.items, `${path}.items`);
  }
}

describe("ops catalog", () => {
  it("formats all 23 Op variants via describeOp without missing cases", () => {
    const allOps: Op[] = [
      { op: "add_stop", dayId: "d1", stop: { id: "s2", time: "12:00", name: "가라쿠", category: "식당", query: "Garaku", note: "", tags: [] } },
      { op: "update_stop", dayId: "d1", stopId: "s1", patch: { time: "20:00" } },
      { op: "delete_stop", dayId: "d1", stopId: "s1" },
      { op: "move_stop", dayId: "d1", stopId: "s1", toIndex: 0 },
      { op: "add_day", day: { id: "d2", date: "2026-12-18", title: "2일차", summary: "", travelMode: "walking", stops: [] } },
      { op: "update_day", dayId: "d1", patch: { title: "첫날" } },
      { op: "delete_day", dayId: "d1" },
      { op: "set_travel_mode", dayId: "d1", travelMode: "walking" },
      { op: "set_theme", theme: "ocean" },
      { op: "set_hotel", patch: { displayName: "새 숙소" } },
      { op: "set_trip", patch: { title: "겨울 삿포로" } },
      { op: "add_flight", flight: sampleTrip.flights![0] },
      { op: "update_flight", flightId: "f1", patch: { departTime: "10:30" } },
      { op: "delete_flight", flightId: "f1" },
      { op: "add_transport", transport: sampleTrip.transports![0] },
      { op: "update_transport", transportId: "tr1", patch: { subtitle: "37분" } },
      { op: "delete_transport", transportId: "tr1" },
      { op: "add_tip", tip: sampleTrip.tips![0] },
      { op: "update_tip", tipId: "tp1", patch: { title: "수정 팁" } },
      { op: "delete_tip", tipId: "tp1" },
      { op: "add_checklist_item", item: sampleTrip.checklist![0] },
      { op: "update_checklist_item", itemId: "ck1", patch: { essential: true } },
      { op: "delete_checklist_item", itemId: "ck1" },
    ];

    expect(new Set(allOps.map((o) => o.op)).size).toBe(OP_NAMES.length);
    for (const op of allOps) {
      const info = describeOp(op, sampleTrip);
      expect(info.label.length).toBeGreaterThan(0);
      expect(info.detail.length).toBeGreaterThan(0);
    }
  });

  it("derives Gemini patch tool schema with all ops and hotel lat/lng coordinates", () => {
    const decl = buildPatchToolDeclaration();
    const itemProps = (decl.parameters as any).properties.ops.items.properties;
    for (const opName of OP_NAMES) {
      expect(itemProps.op.description).toContain(opName);
    }
    expect(itemProps.hotel.properties).toHaveProperty("lat");
    expect(itemProps.hotel.properties).toHaveProperty("lng");
    expect(itemProps).not.toHaveProperty("patch");
    assertObjectSchemasHaveProperties(decl.parameters);
  });

  it("classifies proposal apply toast notices across stops, tips, checklist, summary, and set_theme", () => {
    expect(summarizeOpsNotice([{ op: "set_theme", theme: "ocean" }], [])).toBe(
      "테마를 변경했습니다.",
    );
    expect(
      summarizeOpsNotice([{ op: "add_tip", tip: sampleTrip.tips![0] }], []),
    ).toBe("여행 팁에 변경 사항을 적용했습니다.");
    expect(
      summarizeOpsNotice([{ op: "add_checklist_item", item: sampleTrip.checklist![0] }], []),
    ).toBe("체크리스트에 변경 사항을 적용했습니다.");
    expect(
      summarizeOpsNotice([{ op: "set_hotel", patch: { name: "New" } }], []),
    ).toBe("여행 요약에 변경 사항을 적용했습니다.");
    expect(
      summarizeOpsNotice([{ op: "delete_day", dayId: "d1" }], []),
    ).toBe("AI 제안을 일정에 반영했습니다.");
    expect(
      summarizeOpsNotice(
        [
          { op: "add_tip", tip: sampleTrip.tips![0] },
          { op: "add_checklist_item", item: sampleTrip.checklist![0] },
        ],
        [],
      ),
    ).toBe("변경 사항을 적용했습니다.");
  });

  it("prefers patch over entity alias in normalizeOps and exports OP_LIMITS", () => {
    expect(OP_LIMITS.daysPerTrip).toBe(60);
    const { ops } = normalizeOps(
      [
        { op: "update_stop", dayId: "d1", stopId: "s1", patch: { name: "신규" }, stop: { name: "구형" } },
        { op: "update_day", dayId: "d1", patch: { title: "신규일" }, day: { title: "구형일" } },
        { op: "set_hotel", patch: { displayName: "신규숙소", lat: 43.06, lng: 141.35 }, hotel: { displayName: "구형숙소" } },
        { op: "set_trip", patch: { title: "신규여행" }, trip: { title: "구형여행" } },
      ],
      sampleTrip,
    );
    expect(ops).toEqual([
      { op: "update_stop", dayId: "d1", stopId: "s1", patch: { name: "신규" } },
      { op: "update_day", dayId: "d1", patch: { title: "신규일" } },
      { op: "set_hotel", patch: { displayName: "신규숙소", lat: 43.06, lng: 141.35 } },
      { op: "set_trip", patch: { title: "신규여행" } },
    ]);
  });
});
