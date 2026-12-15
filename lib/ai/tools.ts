import { type FunctionDeclaration, type Schema, type Tool, Type } from "@google/genai";
import { OP_NAMES } from "../ops-catalog";
import { THEME_IDS, TIP_TONES, TRAVEL_MODES } from "../types";
export { lookupPlace, searchNaver, stripHtml } from "./providers";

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

export const AGENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_naver",
    description:
      "Search Naver blogs, cafes, or web docs for recent Korean traveler reviews, wait times, and practical tips.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Korean search query (e.g. '오타루 르타오 본점 웨이팅')" },
        target: { type: Type.STRING, description: "blog | cafe | web (default: blog)" },
        limit: { type: Type.NUMBER, description: "Result count from 1 to 5" },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_place",
    description:
      "Look up official address, opening hours, rating, coordinates (lat/lng), and Google Maps URI via Google Places API.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "Place name + city (e.g. 'LeTAO Main Store Otaru')" },
        region: { type: Type.STRING, description: "ISO country code (e.g. JP, AU, KR)" },
      },
      required: ["query"],
    },
  },
  {
    name: "ask_user_clarification",
    description:
      "Ask the user before proceeding when dates, preferences, budget, transit mode, or target day/stop are too ambiguous to guess.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: "Short, clear question in Korean" },
        context: { type: Type.STRING, description: "One-line Korean explanation of why this choice is needed" },
        options: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "2-4 quick-reply chip labels in Korean",
        },
        allowFreeText: { type: Type.BOOLEAN, description: "Whether free-text input is allowed" },
      },
      required: ["question", "options"],
    },
  },
  buildPatchToolDeclaration(),
];

export function buildGeminiTools(options?: {
  readOnly?: boolean;
  naver?: boolean;
  places?: boolean;
  allowProposal?: boolean;
  allowClarification?: boolean;
}): Tool[] {
  const declarations = AGENT_FUNCTION_DECLARATIONS.filter((decl) => {
    if (
      (options?.readOnly || options?.allowProposal === false) &&
      decl.name === "propose_itinerary_patch"
    ) {
      return false;
    }
    if (options?.allowClarification === false && decl.name === "ask_user_clarification") {
      return false;
    }
    if (options?.naver === false && decl.name === "search_naver") return false;
    if (options?.places === false && decl.name === "lookup_place") return false;
    return true;
  });
  return declarations.length > 0
    ? [{ googleSearch: {} }, { functionDeclarations: declarations }]
    : [{ googleSearch: {} }];
}
