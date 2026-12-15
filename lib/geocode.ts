import { createCombinedTimeoutSignal, lookupPlace } from "./ai/providers";

export type GeocodeItem = {
  id: string;
  query: string;
  destination?: string;
};

export type GeocodeResult = {
  id: string;
  lat: number | null;
  lng: number | null;
  source?: "places" | "nominatim";
};

const GEOCODE_TIMEOUT_MS = 6_000;
const BATCH_CONCURRENCY = 2;

function isValidCoordinates(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

/** Appends the primary destination to `query` when not already included. */
export function buildGeocodeQuery(query: string, destination?: string): string {
  const q = query.trim();
  const dest = destination?.trim();
  if (!q || !dest) return q;
  const primaryDest = dest.split(",")[0]?.trim() || dest;
  if (
    q.toLowerCase().includes(primaryDest.toLowerCase()) ||
    q.toLowerCase().includes(dest.toLowerCase())
  ) {
    return q;
  }
  return `${q} ${primaryDest}`;
}

/** Resolves a single query via OpenStreetMap Nominatim, returning null on miss or failure. */
export async function geocodeNominatim(
  query: string,
  fetchImpl: typeof fetch = fetch,
  externalSignal?: AbortSignal,
): Promise<{ lat: number; lng: number } | null> {
  const trimmed = query.trim();
  if (!trimmed || externalSignal?.aborted) return null;

  const url = new URL("https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", trimmed.slice(0, 200));
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");

  const combined = createCombinedTimeoutSignal(GEOCODE_TIMEOUT_MS, externalSignal);
  try {
    const res = await fetchImpl(url.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "Planit/2.0 (travel itinerary route mapper)",
      },
      signal: combined.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Array<{ lat?: string; lon?: string }>;
    const first = data?.[0];
    if (
      !first ||
      first.lat == null ||
      first.lon == null ||
      String(first.lat).trim() === "" ||
      String(first.lon).trim() === ""
    ) {
      return null;
    }
    const lat = Number(first.lat);
    const lng = Number(first.lon);
    if (!isValidCoordinates(lat, lng)) {
      return null;
    }
    return { lat, lng };
  } catch {
    return null;
  } finally {
    combined.cleanup();
  }
}

/** Geocodes a single Stop query using Google Places (primary) with Nominatim fallback. */
export async function geocodePlace(
  item: GeocodeItem,
  deps?: {
    fetchImpl?: typeof fetch;
    placesKey?: string;
    signal?: AbortSignal;
  },
): Promise<GeocodeResult> {
  if (deps?.signal?.aborted) return { id: item.id, lat: null, lng: null };

  const fetchImpl = deps?.fetchImpl ?? fetch;
  const placesKey =
    deps?.placesKey !== undefined ? deps.placesKey.trim() : process.env.GOOGLE_PLACES_API_KEY?.trim();
  const fullQuery = buildGeocodeQuery(item.query, item.destination);
  if (!fullQuery) return { id: item.id, lat: null, lng: null };

  if (placesKey) {
    const placesRes = await lookupPlace(
      { query: fullQuery },
      fetchImpl,
      placesKey,
      { signal: deps?.signal },
    );
    if (
      placesRes.ok &&
      placesRes.place &&
      typeof placesRes.place.lat === "number" &&
      typeof placesRes.place.lng === "number" &&
      isValidCoordinates(placesRes.place.lat, placesRes.place.lng)
    ) {
      return {
        id: item.id,
        lat: placesRes.place.lat,
        lng: placesRes.place.lng,
        source: "places",
      };
    }
    if (deps?.signal?.aborted) return { id: item.id, lat: null, lng: null };
  }

  const nom = await geocodeNominatim(fullQuery, fetchImpl, deps?.signal);
  if (nom) {
    return { id: item.id, lat: nom.lat, lng: nom.lng, source: "nominatim" };
  }
  return { id: item.id, lat: null, lng: null };
}

/** Geocodes a batch of items, deduplicating equivalent queries and bounding concurrency. */
export async function geocodeBatch(
  items: readonly GeocodeItem[],
  deps?: {
    fetchImpl?: typeof fetch;
    placesKey?: string;
    signal?: AbortSignal;
  },
): Promise<GeocodeResult[]> {
  const deduped = new Map<string, GeocodeItem>();
  const itemKey = (item: GeocodeItem) =>
    buildGeocodeQuery(item.query, item.destination).toLowerCase().replace(/\s+/g, " ");

  for (const item of items) {
    const key = itemKey(item);
    if (key && !deduped.has(key)) deduped.set(key, item);
  }

  const uniqueEntries = Array.from(deduped.entries());
  const cache = new Map<string, Omit<GeocodeResult, "id">>();
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueEntries.length) {
      const idx = cursor;
      cursor += 1;
      const [key, sample] = uniqueEntries[idx];
      const res = await geocodePlace(sample, deps);
      cache.set(key, {
        lat: res.lat,
        lng: res.lng,
        ...(res.source ? { source: res.source } : {}),
      });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(BATCH_CONCURRENCY, uniqueEntries.length) }, () => worker()),
  );

  return items.map((item) => {
    const hit = cache.get(itemKey(item));
    if (!hit) return { id: item.id, lat: null, lng: null };
    return hit.source
      ? { id: item.id, lat: hit.lat, lng: hit.lng, source: hit.source }
      : { id: item.id, lat: hit.lat, lng: hit.lng };
  });
}
