import { GoogleGenAI } from "@google/genai";
import type { PlaceCard, SourceRef } from "../types";

export type StreamClient = {
  models: {
    generateContentStream: (req: any) => Promise<AsyncIterable<any>>;
  };
};

export type NaverSearchArgs = { query: string; target?: "blog" | "cafe" | "web"; limit?: number };
export type NaverSearchResult = {
  ok: boolean;
  note?: string;
  items: Array<{ title: string; snippet: string; url: string; date?: string }>;
  sources: SourceRef[];
};
export type PlaceLookupArgs = { query: string; region?: string };
export type PlaceLookupResult = { ok: boolean; note?: string; place?: PlaceCard; sources: SourceRef[] };

export type AgentProviders = {
  streamClient: StreamClient;
  model?: string;
  searchNaver?: (args: NaverSearchArgs) => Promise<NaverSearchResult>;
  lookupPlace?: (args: PlaceLookupArgs) => Promise<PlaceLookupResult>;
};

type ProviderEnv = Record<string, string | undefined>;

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

function naverCredentials(env: ProviderEnv) {
  const clientId = env.NAVER_CLIENT_ID?.trim();
  const clientSecret = env.NAVER_CLIENT_SECRET?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export function unavailableNaverSearch(): NaverSearchResult {
  return { ok: false, note: "네이버 API 키가 설정되지 않아 Google 검색으로 대체합니다.", items: [], sources: [] };
}

export async function searchNaver(
  args: NaverSearchArgs,
  fetchImpl: typeof fetch = fetch,
  credentials = naverCredentials(process.env),
): Promise<NaverSearchResult> {
  if (!credentials) return unavailableNaverSearch();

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
        "X-NCP-APIGW-API-KEY-ID": credentials.clientId,
        "X-NCP-APIGW-API-KEY": credentials.clientSecret,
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

export function unavailablePlaceLookup(): PlaceLookupResult {
  return { ok: false, note: "Google Places API 키가 설정되지 않아 웹 검색 결과만 사용합니다.", sources: [] };
}

export async function lookupPlace(
  args: PlaceLookupArgs,
  fetchImpl: typeof fetch = fetch,
  apiKey = process.env.GOOGLE_PLACES_API_KEY?.trim(),
): Promise<PlaceLookupResult> {
  if (!apiKey) return unavailablePlaceLookup();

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

export function createDefaultProviders(params: {
  apiKey: string;
  client?: StreamClient;
  env?: ProviderEnv;
  fetchImpl?: typeof fetch;
}): AgentProviders {
  const env = params.env ?? process.env;
  const providers: AgentProviders = {
    streamClient: params.client ?? new GoogleGenAI({ apiKey: params.apiKey }),
    model: env.GEMINI_MODEL?.trim(),
  };
  const naver = naverCredentials(env);
  if (naver) {
    providers.searchNaver = (args) => searchNaver(args, params.fetchImpl, naver);
  }
  const placesKey = env.GOOGLE_PLACES_API_KEY?.trim();
  if (placesKey) {
    providers.lookupPlace = (args) => lookupPlace(args, params.fetchImpl, placesKey);
  }
  return providers;
}
