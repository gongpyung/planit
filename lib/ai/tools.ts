import { type FunctionDeclaration, type Schema, type Tool, Type } from "@google/genai";
import type { PlaceCard, SourceRef } from "../types";

export function stripHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .trim();
}

const NAVER_ENDPOINTS = {
  blog: "https://naverapihub.apigw.ntruss.com/search/v1/blog",
  cafe: "https://naverapihub.apigw.ntruss.com/search/v1/cafearticle",
  web: "https://naverapihub.apigw.ntruss.com/search/v1/webkr",
} as const;

async function fetchJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  label: string,
): Promise<{ ok: true; data: T } | { ok: false; note: string }> {
  try {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, note: `${label} 오류 (${res.status})` };
    return { ok: true, data: (await res.json()) as T };
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "시간 초과" : "요청 실패";
    return { ok: false, note: `${label} ${reason}` };
  }
}

export async function searchNaver(
  args: { query: string; target?: "blog" | "cafe" | "web"; limit?: number },
  fetchImpl: typeof fetch = fetch,
): Promise<{
  ok: boolean;
  note?: string;
  items: Array<{ title: string; snippet: string; url: string; date?: string }>;
  sources: SourceRef[];
}> {
  const clientId = process.env.NAVER_CLIENT_ID?.trim();
  const clientSecret = process.env.NAVER_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return {
      ok: false,
      note: "네이버 API 키가 설정되지 않아 Google 검색으로 대체합니다.",
      items: [],
      sources: [],
    };
  }

  const target = args.target && args.target in NAVER_ENDPOINTS ? args.target : "blog";
  const display = Math.min(Math.max(Math.trunc(args.limit ?? 4), 1), 5);
  const url = new URL(NAVER_ENDPOINTS[target]);
  url.searchParams.set("query", args.query.slice(0, 120));
  url.searchParams.set("display", String(display));
  url.searchParams.set("sort", "sim");

  const result = await fetchJson<{
    items?: Array<{ title?: string; description?: string; link?: string; postdate?: string }>;
  }>(
    fetchImpl,
    url.toString(),
    {
      headers: {
        "X-NCP-APIGW-API-KEY-ID": clientId,
        "X-NCP-APIGW-API-KEY": clientSecret,
      },
    },
    "네이버 검색",
  );
  if (!result.ok) {
    return { ok: false, note: result.note, items: [], sources: [] };
  }

  const items = (result.data.items ?? []).map((item) => ({
    title: stripHtml(item.title ?? ""),
    snippet: stripHtml(item.description ?? ""),
    url: item.link ?? "",
    date: item.postdate,
  }));

  const sources: SourceRef[] = items
    .filter((i) => i.url)
    .map((i) => ({ provider: "naver", title: i.title, url: i.url, snippet: i.snippet }));

  return { ok: true, items, sources };
}

const PLACES_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.regularOpeningHours.weekdayDescriptions",
  "places.googleMapsUri",
  "places.businessStatus",
].join(",");

export async function lookupPlace(
  args: { query: string; region?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; note?: string; place?: PlaceCard; sources: SourceRef[] }> {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      note: "Google Places API 키가 설정되지 않아 웹 검색 결과만 사용합니다.",
      sources: [],
    };
  }

  const result = await fetchJson<{
    places?: Array<{
      id?: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      location?: { latitude?: number; longitude?: number };
      rating?: number;
      userRatingCount?: number;
      regularOpeningHours?: { weekdayDescriptions?: string[] };
      googleMapsUri?: string;
      businessStatus?: string;
    }>;
  }>(
    fetchImpl,
    "https://places.googleapis.com/v1/places:searchText",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": PLACES_FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: args.query.slice(0, 160),
        languageCode: "ko",
        regionCode: args.region?.slice(0, 4),
        maxResultCount: 1,
      }),
    },
    "Places 조회",
  );
  if (!result.ok) {
    return { ok: false, note: result.note, sources: [] };
  }

  const first = result.data.places?.[0];
  if (!first) {
    return { ok: false, note: "일치하는 장소를 찾지 못했습니다.", sources: [] };
  }

  const place: PlaceCard = {
    placeId: first.id,
    name: first.displayName?.text ?? args.query,
    address: first.formattedAddress,
    rating: first.rating,
    userRatingCount: first.userRatingCount,
    hours: first.regularOpeningHours?.weekdayDescriptions,
    lat: first.location?.latitude,
    lng: first.location?.longitude,
    googleMapsUri: first.googleMapsUri,
    businessStatus: first.businessStatus,
  };

  const sources: SourceRef[] = place.googleMapsUri
    ? [{ provider: "places", title: place.name, url: place.googleMapsUri, snippet: place.address }]
    : [];

  return { ok: true, place, sources };
}

const STOP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    time: { type: Type.STRING, description: "표시 시간 (예: '09:30', '점심', '선택')" },
    name: { type: Type.STRING, description: "장소 이름" },
    category: { type: Type.STRING, description: "분류 (예: 카페, 식당, 관광, 이동, 숙소)" },
    query: { type: Type.STRING, description: "Google Maps 검색어 ('상호명 지역명')" },
    note: { type: Type.STRING, description: "한두 문장 메모 (영업시간·팁 등)" },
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
    travelMode: { type: Type.STRING, description: "walking | transit | driving" },
    stops: { type: Type.ARRAY, items: STOP_SCHEMA },
  },
};

const FLIGHT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    label: { type: Type.STRING, description: "구간 표시 (예: '가는 편', '오는 편')" },
    airline: { type: Type.STRING, description: "항공사 (예: '진에어')" },
    flightNumber: { type: Type.STRING, description: "편명 (예: 'LJ301')" },
    date: { type: Type.STRING, description: "YYYY-MM-DD 또는 표시 날짜" },
    from: { type: Type.STRING, description: "출발지·공항 (예: '인천(ICN)')" },
    to: { type: Type.STRING, description: "도착지·공항 (예: '신치토세(CTS)')" },
    departTime: { type: Type.STRING, description: "출발 시각 (예: '08:30')" },
    arriveTime: { type: Type.STRING, description: "도착 시각 (예: '11:15')" },
    duration: { type: Type.STRING },
    terminal: { type: Type.STRING },
    note: { type: Type.STRING },
  },
};

const TRANSPORT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: "제목 (예: '공항 쾌속 열차', 'IC카드')" },
    subtitle: { type: Type.STRING },
    badge: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    details: { type: Type.ARRAY, items: { type: Type.STRING }, description: "핵심 안내 문장 목록" },
    linkUrl: { type: Type.STRING },
    linkLabel: { type: Type.STRING },
  },
};

const TIP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    category: { type: Type.STRING, description: "분류 (예: '맛집·카페', '교통', '안전·주의', '쇼핑')" },
    title: { type: Type.STRING, description: "팁 제목" },
    badge: { type: Type.STRING },
    tone: { type: Type.STRING, description: "neutral | positive | warning | accent" },
    bullets: { type: Type.ARRAY, items: { type: Type.STRING }, description: "핵심 불릿 목록" },
    location: { type: Type.STRING },
    linkUrl: { type: Type.STRING },
    linkLabel: { type: Type.STRING },
  },
};

const CHECKLIST_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    category: { type: Type.STRING, description: "분류 (예: '서류·금융', '의류·방한', '임산부·건강', '전자기기')" },
    text: { type: Type.STRING, description: "준비물 항목 내용" },
    note: { type: Type.STRING },
    essential: { type: Type.BOOLEAN, description: "필수 준비물 여부" },
  },
};

export const AGENT_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_naver",
    description:
      "네이버 블로그·카페·웹 문서를 검색해 한국인 여행자의 최신 후기, 웨이팅, 영업 팁을 조사한다.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "한국어 검색어 (예: '오타루 르타오 본점 웨이팅')" },
        target: { type: Type.STRING, description: "blog | cafe | web (기본 blog)" },
        limit: { type: Type.NUMBER, description: "1~5 사이 결과 수" },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_place",
    description:
      "Google Places API로 특정 장소의 공식 주소, 영업시간, 평점, 위경도(lat/lng), 지도 링크를 확인한다.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: "상호명 + 도시 (예: 'LeTAO Main Store Otaru')" },
        region: { type: Type.STRING, description: "국가 코드 (예: JP, AU, KR)" },
      },
      required: ["query"],
    },
  },
  {
    name: "ask_user_clarification",
    description:
      "날짜·취향·예산·이동 수단·대상 날짜 등 조건이 모호해 임의로 고르면 안 될 때 사용자에게 먼저 질문한다.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: { type: Type.STRING, description: "사용자에게 묻는 짧고 명확한 한국어 질문" },
        context: { type: Type.STRING, description: "왜 이 선택이 필요한지 한 줄 배경 설명" },
        options: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: "2~4개의 빠른 선택지 칩",
        },
        allowFreeText: { type: Type.BOOLEAN, description: "직접 입력 허용 여부" },
      },
      required: ["question", "options"],
    },
  },
  {
    name: "propose_itinerary_patch",
    description:
      "조사를 마친 뒤 일정표에 반영할 변경 제안 카드를 생성한다. 사용자가 버튼을 눌러 승인해야 반영된다.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING, description: "무엇이 어떻게 바뀌는지 한 문장 요약" },
        ops: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              op: {
                type: Type.STRING,
                description:
                  "add_stop | update_stop | delete_stop | move_stop | add_day | update_day | delete_day | set_travel_mode | set_theme | set_hotel | set_trip | add_flight | update_flight | delete_flight | add_transport | update_transport | delete_transport | add_tip | update_tip | delete_tip | add_checklist_item | update_checklist_item | delete_checklist_item",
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
              travelMode: { type: Type.STRING },
              theme: { type: Type.STRING },
              hotel: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  displayName: { type: Type.STRING },
                  query: { type: Type.STRING },
                  address: { type: Type.STRING },
                  note: { type: Type.STRING },
                },
              },
              trip: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  destination: { type: Type.STRING },
                  eyebrow: { type: Type.STRING },
                  heroImage: { type: Type.STRING },
                  startDate: { type: Type.STRING },
                  endDate: { type: Type.STRING },
                },
              },
            },
            required: ["op"],
          },
        },
      },
      required: ["summary", "ops"],
    },
  },
];

export function buildGeminiTools(options?: { readOnly?: boolean }): Tool[] {
  const declarations = options?.readOnly
    ? AGENT_FUNCTION_DECLARATIONS.filter((decl) => decl.name !== "propose_itinerary_patch")
    : AGENT_FUNCTION_DECLARATIONS;
  return [{ googleSearch: {} }, { functionDeclarations: declarations }];
}
