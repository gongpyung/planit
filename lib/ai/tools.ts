import { type FunctionDeclaration, type Tool, Type } from "@google/genai";
import { buildPatchToolDeclaration } from "../ops-catalog";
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
}): Tool[] {
  const declarations = AGENT_FUNCTION_DECLARATIONS.filter((decl) => {
    if (options?.readOnly && decl.name === "propose_itinerary_patch") return false;
    if (options?.naver === false && decl.name === "search_naver") return false;
    if (options?.places === false && decl.name === "lookup_place") return false;
    return true;
  });
  return [{ googleSearch: {} }, { functionDeclarations: declarations }];
}
