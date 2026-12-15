import { safeHttpUrl } from "./format";
import type { PlaceCard, Stop, TravelMode } from "./types";

export function googleSearchUrl(query: string): string {
  const url = new URL("https://www.google.com/maps/search/");
  url.searchParams.set("api", "1");
  url.searchParams.set("query", query);
  return url.toString();
}

export function googleEmbedUrl(query: string): string {
  const url = new URL("https://maps.google.com/maps");
  url.searchParams.set("q", query);
  url.searchParams.set("output", "embed");
  return url.toString();
}

export function googleRouteUrl(
  stops: Pick<Stop, "query">[],
  travelMode: TravelMode = "walking",
  fallbackQuery = "",
): string {
  const routeStops = stops.filter((stop) => stop.query);
  if (routeStops.length === 0) return googleSearchUrl(fallbackQuery || "Google Maps");
  if (routeStops.length === 1) return googleSearchUrl(routeStops[0].query);

  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("origin", routeStops[0].query);
  url.searchParams.set("destination", routeStops[routeStops.length - 1].query);
  url.searchParams.set("travelmode", travelMode);

  const waypoints = routeStops.slice(1, -1).map((s) => s.query).join("|");
  if (waypoints) url.searchParams.set("waypoints", waypoints);
  return url.toString();
}

const KOREAN_TOP_LEVEL_DIVISIONS = [
  "서울특별시",
  "부산광역시",
  "대구광역시",
  "인천광역시",
  "광주광역시",
  "대전광역시",
  "울산광역시",
  "세종특별자치시",
  "경기도",
  "강원특별자치도",
  "강원도",
  "충청북도",
  "충청남도",
  "전북특별자치도",
  "전라북도",
  "전라남도",
  "경상북도",
  "경상남도",
  "제주특별자치도",
  "제주도",
] as const;

const FOREIGN_DESTINATION_MARKERS = [
  "일본",
  "홋카이도",
  "도쿄",
  "오사카",
  "교토",
  "후쿠오카",
  "삿포로",
  "호주",
  "시드니",
  "미국",
  "유럽",
  "프랑스",
  "영국",
  "태국",
  "베트남",
  "대만",
  "중국",
  "홍콩",
  "싱가포르",
];

const FOREIGN_DESTINATION_ENGLISH_REGEX =
  /\b(?:japan|australia|usa|united\s+states|north\s+korea)\b/i;

const FOREIGN_ADDRESS_COUNTRY_MARKERS = [
  "일본",
  "호주",
  "미국",
  "중국",
  "대만",
  "태국",
  "베트남",
  "프랑스",
  "영국",
  "독일",
  "이탈리아",
  "스페인",
  "캐나다",
  "싱가포르",
  "홍콩",
  "홋카이도",
  "도쿄도",
  "오사카부",
  "교토부",
  "북한",
];

const KOREAN_DESTINATION_MARKERS = [
  "한국",
  "대한민국",
  "국내",
  "서울",
  "부산",
  "제주",
  "서귀포",
  "인천",
  "대구",
  "대전",
  "광주",
  "울산",
  "세종",
  "강릉",
  "속초",
  "양양",
  "춘천",
  "평창",
  "경주",
  "포항",
  "안동",
  "통영",
  "거제",
  "남해",
  "여수",
  "순천",
  "목포",
  "담양",
  "전주",
  "군산",
  "수원",
  "가평",
  "파주",
  "용인",
  "태안",
  "보령",
  "공주",
  "부여",
  "단양",
  "충주",
  "청주",
  "천안",
  "울릉도",
  "충북",
  "충남",
  "전북",
  "전남",
  "경북",
  "경남",
  "강원",
];

const KOREAN_DESTINATION_ENGLISH_REGEX =
  /\b(?:south\s+korea|republic\s+of\s+korea|korea|seoul|busan|jeju|seogwipo|incheon|daegu|daejeon|gwangju|ulsan|sejong|gangneung|sokcho|gyeongju|yeosu|jeonju|suwon|chuncheon|tongyeong|geoje|andong|pohang|mokpo|suncheon|gapyeong)\b/i;

const NORTH_KOREA_REGEX = /조선민주주의인민공화국|\bnorth\s+korea\b/i;

export function naverMapSearchUrl(query: string): string {
  const clean = query.trim() || "네이버 지도";
  const encoded = encodeURIComponent(clean).replace(/[()]/g, (ch) => (ch === "(" ? "%28" : "%29"));
  return `https://map.naver.com/p/search/${encoded}`;
}

export function buildNaverMapQuery(name: string, address?: string): string {
  const cleanName = name.trim();
  const rawAddress = address?.trim() ?? "";
  if (!rawAddress) return cleanName;

  const cleanedAddress = rawAddress
    .replace(/^대한민국\s*/i, "")
    .replace(/\b\d{5}\b/g, " ")
    .replace(/,/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleanName) return cleanedAddress;

  const tokens = cleanedAddress.split(/\s+/).filter(Boolean);
  const regionTokens: string[] = [];
  for (const token of tokens) {
    if (token === "홋카이도" || token === "도쿄도") continue;
    const isTopLevel = KOREAN_TOP_LEVEL_DIVISIONS.some((div) => div === token);
    const isSubAdmin = /^[가-힣]{1,10}(?:시|군|구)$/.test(token);
    if (isTopLevel || isSubAdmin) {
      regionTokens.push(token);
      if (regionTokens.length >= 2) break;
    } else if (regionTokens.length > 0) {
      break;
    }
  }

  const missingRegions = regionTokens.filter((token) => !cleanName.includes(token));
  return missingRegions.length > 0 ? `${cleanName} ${missingRegions.join(" ")}` : cleanName;
}

export function isKoreanAddress(address?: string): boolean {
  const trimmed = address?.trim();
  if (!trimmed) return false;
  if (NORTH_KOREA_REGEX.test(trimmed)) return false;

  if (trimmed.includes("대한민국")) return true;
  if (/\b(?:south\s+korea|republic\s+of\s+korea)\b/i.test(trimmed)) return true;
  if (/(?:^|,\s*)korea(?:\s+\d{5})?$/i.test(trimmed)) return true;

  return KOREAN_TOP_LEVEL_DIVISIONS.some((division) => trimmed.includes(division));
}

export function isKoreanDestination(destination?: string): boolean {
  const trimmed = destination?.trim();
  if (!trimmed) return false;
  if (FOREIGN_DESTINATION_ENGLISH_REGEX.test(trimmed)) return false;
  if (FOREIGN_DESTINATION_MARKERS.some((marker) => trimmed.includes(marker))) return false;
  if (isKoreanAddress(trimmed)) return true;
  if (KOREAN_DESTINATION_ENGLISH_REGEX.test(trimmed)) return true;

  return KOREAN_DESTINATION_MARKERS.some((marker) => trimmed.includes(marker));
}

export function isDomesticKoreaPlace(
  place: Pick<PlaceCard, "address">,
  context?: { region?: string; destination?: string },
): boolean {
  const region = context?.region?.trim().toUpperCase();
  if (region === "KR") return true;
  if (region && /^[A-Z]{2}$/.test(region)) return false;

  const address = place.address?.trim();
  if (address) {
    if (isKoreanAddress(address)) return true;
    const hasForeignScriptOrMarker =
      /[\u3040-\u30ff\u4e00-\u9fff〒A-Za-z]/.test(address) ||
      FOREIGN_ADDRESS_COUNTRY_MARKERS.some((marker) => address.includes(marker));
    if (hasForeignScriptOrMarker) return false;
  }

  return isKoreanDestination(context?.destination);
}

export function resolvePlaceMapLink(
  place: Pick<PlaceCard, "name" | "address" | "googleMapsUri" | "naverMapUrl">,
  context?: { region?: string; destination?: string },
): { provider: "naver" | "google"; label: string; url: string } {
  if (isDomesticKoreaPlace(place, context)) {
    const query = buildNaverMapQuery(place.name, place.address);
    return {
      provider: "naver",
      label: "네이버 지도",
      url: safeHttpUrl(place.naverMapUrl) || naverMapSearchUrl(query),
    };
  }

  const query = place.address ? `${place.name} ${place.address}` : place.name;
  return {
    provider: "google",
    label: "Google Maps",
    url: safeHttpUrl(place.googleMapsUri) || googleSearchUrl(query),
  };
}

const MARKDOWN_MAP_LINK_REGEX =
  /(\[[^\]\n]+\]\()(https?:\/\/(?:(?:www\.google\.com\/maps|maps\.google\.com)\/|map\.naver\.com\/)(?:[^()\n]|\([^()\n]*\))+)(\))/g;

export function normalizeMarkdownMapLinks(markdown: string): string {
  return markdown.replace(MARKDOWN_MAP_LINK_REGEX, (_match, prefix: string, url: string, suffix: string) => {
    const encoded = url
      .replace(/ /g, "%20")
      .replace(/\(/g, "%28")
      .replace(/\)/g, "%29");
    return `${prefix}${encoded}${suffix}`;
  });
}
