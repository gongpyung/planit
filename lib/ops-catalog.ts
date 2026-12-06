import { type FunctionDeclaration, type Schema, Type } from "@google/genai";
import { monthDay } from "./format";
import { TRAVEL_MODE_LABELS } from "./labels";
import { THEME_MAP } from "./themes";
import {
  THEME_IDS,
  TIP_TONES,
  TRAVEL_MODES,
  type Op,
  type Trip,
} from "./types";

const OP_REGISTRY: Record<Op["op"], true> = {
  add_stop: true,
  update_stop: true,
  delete_stop: true,
  move_stop: true,
  add_day: true,
  update_day: true,
  delete_day: true,
  set_travel_mode: true,
  set_theme: true,
  set_hotel: true,
  set_trip: true,
  add_flight: true,
  update_flight: true,
  delete_flight: true,
  add_transport: true,
  update_transport: true,
  delete_transport: true,
  add_tip: true,
  update_tip: true,
  delete_tip: true,
  add_checklist_item: true,
  update_checklist_item: true,
  delete_checklist_item: true,
};

export const OP_NAMES = Object.keys(OP_REGISTRY) as readonly Op["op"][];

const STOP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    time: { type: Type.STRING, description: "Display time in Korean (e.g. '09:30', '점심', '선택')" },
    name: { type: Type.STRING, description: "Place name" },
    category: { type: Type.STRING, description: "Category (e.g. '카페', '식당', '관광', '이동', '숙소')" },
    query: { type: Type.STRING, description: "Google Maps query ('Name City')" },
    note: { type: Type.STRING, description: "1-2 sentence Korean note (hours, tips, etc.)" },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    booked: { type: Type.BOOLEAN },
    free: { type: Type.BOOLEAN },
    lat: { type: Type.NUMBER },
    lng: { type: Type.NUMBER },
  },
};

const DAY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    date: { type: Type.STRING, description: "YYYY-MM-DD" },
    title: { type: Type.STRING },
    summary: { type: Type.STRING },
    travelMode: { type: Type.STRING, description: TRAVEL_MODES.join(" | ") },
    stops: { type: Type.ARRAY, items: STOP_SCHEMA },
  },
};

const FLIGHT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    label: { type: Type.STRING, description: "Leg label (e.g. '가는 편', '오는 편')" },
    airline: { type: Type.STRING, description: "Airline name (e.g. '대한항공')" },
    flightNumber: { type: Type.STRING, description: "Flight number (e.g. 'KE765')" },
    date: { type: Type.STRING, description: "YYYY-MM-DD or display date" },
    from: { type: Type.STRING, description: "Origin airport (e.g. '인천(ICN)')" },
    to: { type: Type.STRING, description: "Destination airport (e.g. '신치토세(CTS)')" },
    departTime: { type: Type.STRING, description: "Departure time (e.g. '08:30')" },
    arriveTime: { type: Type.STRING, description: "Arrival time (e.g. '11:15')" },
    duration: { type: Type.STRING },
    terminal: { type: Type.STRING },
    note: { type: Type.STRING },
  },
};

const TRANSPORT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "Title in Korean (e.g. '공항 쾌속 열차', 'IC카드')" },
    subtitle: { type: Type.STRING },
    badge: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    details: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Key Korean bullet points" },
    linkUrl: { type: Type.STRING },
    linkLabel: { type: Type.STRING },
  },
};

const TIP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    category: { type: Type.STRING, description: "Category (e.g. '맛집·카페', '교통', '안전·주의', '쇼핑')" },
    title: { type: Type.STRING, description: "Tip title in Korean" },
    badge: { type: Type.STRING },
    tone: { type: Type.STRING, description: TIP_TONES.join(" | ") },
    bullets: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Key Korean bullet points" },
    location: { type: Type.STRING },
    linkUrl: { type: Type.STRING },
    linkLabel: { type: Type.STRING },
  },
};

const CHECKLIST_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    category: { type: Type.STRING, description: "Category (e.g. '서류·금융', '의류·방한', '임산부·건강', '전자기기')" },
    text: { type: Type.STRING, description: "Checklist item text in Korean" },
    note: { type: Type.STRING },
    essential: { type: Type.BOOLEAN, description: "Whether the item is essential" },
  },
};

const HOTEL_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    displayName: { type: Type.STRING },
    query: { type: Type.STRING },
    address: { type: Type.STRING },
    note: { type: Type.STRING },
    lat: { type: Type.NUMBER },
    lng: { type: Type.NUMBER },
  },
};

const TRIP_META_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING },
    destination: { type: Type.STRING },
    eyebrow: { type: Type.STRING },
    heroImage: { type: Type.STRING },
    startDate: { type: Type.STRING },
    endDate: { type: Type.STRING },
  },
};

export function buildPatchToolDeclaration(): FunctionDeclaration {
  return {
    name: "propose_itinerary_patch",
    description:
      "Create a pending trip change proposal card after research. Applied only after user approval.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: "One-sentence Korean summary of the proposed changes" },
        ops: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              op: {
                type: Type.STRING,
                description: OP_NAMES.map((name) =>
                  name === "move_stop" ? "move_stop (within same dayId)" : name,
                ).join(" | "),
              },
              dayId: { type: Type.STRING },
              stopId: { type: Type.STRING },
              flightId: { type: Type.STRING },
              transportId: { type: Type.STRING },
              tipId: { type: Type.STRING },
              itemId: { type: Type.STRING },
              index: { type: Type.NUMBER },
              toIndex: { type: Type.NUMBER },
              patch: { type: Type.OBJECT, description: "Partial update fields for update_* / set_hotel / set_trip ops" },
              stop: STOP_SCHEMA,
              day: DAY_SCHEMA,
              flight: FLIGHT_SCHEMA,
              transport: TRANSPORT_SCHEMA,
              tip: TIP_SCHEMA,
              item: CHECKLIST_ITEM_SCHEMA,
              travelMode: { type: Type.STRING, description: TRAVEL_MODES.join(" | ") },
              theme: { type: Type.STRING, description: THEME_IDS.join(" | ") },
              hotel: HOTEL_SCHEMA,
              trip: TRIP_META_SCHEMA,
            },
            required: ["op"],
          },
        },
      },
      required: ["summary", "ops"],
    },
  };
}

export type OpBadgeInfo = {
  className: string;
  label: string;
  ariaLabel: string;
  detail: string;
};

function describeDay(trip: Trip | null | undefined, dayId: string): string {
  if (!trip) return dayId;
  const idx = trip.days.findIndex((day) => day.id === dayId);
  if (idx < 0) return dayId;
  const day = trip.days[idx];
  return `${idx + 1}일 (${monthDay(day.date)})`;
}

function describeStop(trip: Trip | null | undefined, dayId: string, stopId: string): string {
  const stop = trip?.days.find((day) => day.id === dayId)?.stops.find((s) => s.id === stopId);
  return stop?.name || stopId;
}

function describeFlight(trip: Trip | null | undefined, flightId: string): string {
  const flight = trip?.flights?.find((f) => f.id === flightId);
  if (!flight) return flightId;
  return flight.flightNumber ? `${flight.label} (${flight.flightNumber})` : flight.label;
}

function describeTransport(trip: Trip | null | undefined, transportId: string): string {
  return trip?.transports?.find((t) => t.id === transportId)?.title || transportId;
}

function describeTip(trip: Trip | null | undefined, tipId: string): string {
  return trip?.tips?.find((t) => t.id === tipId)?.title || tipId;
}

function describeChecklistItem(trip: Trip | null | undefined, itemId: string): string {
  return trip?.checklist?.find((i) => i.id === itemId)?.text || itemId;
}

function assertNever(value: never): never {
  throw new Error(`Unhandled op: ${JSON.stringify(value)}`);
}

export function describeOp(op: Op, trip?: Trip | null): OpBadgeInfo {
  switch (op.op) {
    case "add_stop":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `${describeDay(trip, op.dayId)} · ${op.stop.time ? `${op.stop.time} ` : ""}${op.stop.name} (${op.stop.category})`,
      };
    case "update_stop": {
      const target = describeStop(trip, op.dayId, op.stopId);
      const next =
        op.patch.name ||
        op.patch.time ||
        op.patch.category ||
        op.patch.note ||
        (op.patch.booked !== undefined ? (op.patch.booked ? "예약 완료" : "예약 해제") : "") ||
        (op.patch.free !== undefined ? (op.patch.free ? "무료/자유" : "유료") : "") ||
        "세부 정보";
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `${describeDay(trip, op.dayId)} · ${target} → ${next}`,
      };
    }
    case "delete_stop":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: `${describeDay(trip, op.dayId)} · ${describeStop(trip, op.dayId, op.stopId)}`,
      };
    case "move_stop":
      return {
        className: "is-move",
        label: "↕",
        ariaLabel: "이동",
        detail: `${describeDay(trip, op.dayId)} · ${describeStop(trip, op.dayId, op.stopId)} (${op.toIndex + 1}번째)`,
      };
    case "add_day":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `${monthDay(op.day.date)} ${op.day.title} (장소 ${op.day.stops.length}개)`,
      };
    case "update_day":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `${describeDay(trip, op.dayId)} · ${op.patch.title || op.patch.summary || "일자 정보"}`,
      };
    case "delete_day":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: describeDay(trip, op.dayId),
      };
    case "set_travel_mode":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `${describeDay(trip, op.dayId)} 이동 수단 → ${TRAVEL_MODE_LABELS[op.travelMode] ?? op.travelMode}`,
      };
    case "set_theme":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `테마 → ${THEME_MAP[op.theme]?.label ?? op.theme}`,
      };
    case "set_hotel":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `숙소 → ${op.patch.displayName || op.patch.name || "정보 변경"}`,
      };
    case "set_trip":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `여행 정보 → ${op.patch.title || op.patch.destination || "정보 변경"}`,
      };
    case "add_flight": {
      const route = op.flight.from && op.flight.to ? ` ${op.flight.from}→${op.flight.to}` : "";
      const code = op.flight.flightNumber ? ` (${op.flight.flightNumber})` : "";
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `항공편 · ${op.flight.label}${code}${route}`,
      };
    }
    case "update_flight":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `항공편 · ${describeFlight(trip, op.flightId)} → ${op.patch.flightNumber || op.patch.departTime || op.patch.arriveTime || op.patch.label || op.patch.note || "정보 변경"}`,
      };
    case "delete_flight":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: `항공편 · ${describeFlight(trip, op.flightId)}`,
      };
    case "add_transport":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `이동 정보 · ${op.transport.title}`,
      };
    case "update_transport":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `이동 정보 · ${describeTransport(trip, op.transportId)} → ${op.patch.title || op.patch.subtitle || "세부 정보"}`,
      };
    case "delete_transport":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: `이동 정보 · ${describeTransport(trip, op.transportId)}`,
      };
    case "add_tip":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `팁 · [${op.tip.category}] ${op.tip.title}`,
      };
    case "update_tip":
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `팁 · ${describeTip(trip, op.tipId)} → ${op.patch.title || op.patch.category || "세부 정보"}`,
      };
    case "delete_tip":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: `팁 · ${describeTip(trip, op.tipId)}`,
      };
    case "add_checklist_item":
      return {
        className: "is-add",
        label: "+",
        ariaLabel: "추가",
        detail: `체크리스트 · [${op.item.category}] ${op.item.text}`,
      };
    case "update_checklist_item": {
      const next =
        op.patch.text ||
        op.patch.category ||
        op.patch.note ||
        (op.patch.essential !== undefined ? (op.patch.essential ? "필수" : "선택") : "") ||
        "세부 정보";
      return {
        className: "is-update",
        label: "~",
        ariaLabel: "수정",
        detail: `체크리스트 · ${describeChecklistItem(trip, op.itemId)} → ${next}`,
      };
    }
    case "delete_checklist_item":
      return {
        className: "is-delete",
        label: "-",
        ariaLabel: "삭제",
        detail: `체크리스트 · ${describeChecklistItem(trip, op.itemId)}`,
      };
    default:
      return assertNever(op);
  }
}

type OpSection = "itinerary" | "tips" | "checklist" | "summary" | "theme";

function opSection(op: Op): OpSection {
  switch (op.op) {
    case "add_stop":
    case "update_stop":
    case "delete_stop":
    case "move_stop":
    case "add_day":
    case "update_day":
    case "delete_day":
    case "set_travel_mode":
      return "itinerary";
    case "add_tip":
    case "update_tip":
    case "delete_tip":
      return "tips";
    case "add_checklist_item":
    case "update_checklist_item":
    case "delete_checklist_item":
      return "checklist";
    case "set_hotel":
    case "set_trip":
    case "add_flight":
    case "update_flight":
    case "delete_flight":
    case "add_transport":
    case "update_transport":
    case "delete_transport":
      return "summary";
    case "set_theme":
      return "theme";
    default:
      return assertNever(op);
  }
}

export function summarizeOpsNotice(ops: Op[], touchedStopIds: string[]): string {
  const sections = new Set<OpSection>(ops.map(opSection));
  if (touchedStopIds.length > 0 || sections.has("itinerary")) {
    return "AI 제안을 일정에 반영했습니다.";
  }
  if (sections.size === 1) {
    if (sections.has("tips")) return "여행 팁에 변경 사항을 적용했습니다.";
    if (sections.has("checklist")) return "체크리스트에 변경 사항을 적용했습니다.";
    if (sections.has("summary")) return "여행 요약에 변경 사항을 적용했습니다.";
    if (sections.has("theme")) return "테마를 변경했습니다.";
  }
  return "변경 사항을 적용했습니다.";
}
