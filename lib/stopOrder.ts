import { hasCoords } from "@/lib/dayRoute";
import type { Day, OpInput, Stop, StopPatch } from "@/lib/types";

export type StopFormValues = {
  time: string;
  name: string;
  category: string;
  query: string;
  note: string;
  tags: string[];
  booked: boolean;
  free: boolean;
};

export type StopFormInput = Omit<StopFormValues, "tags"> & { tagsInput: string };

export function normalizeStopFormValues(input: StopFormInput): StopFormValues {
  const name = input.name.trim();
  return {
    time: input.time.trim(),
    name,
    category: input.category.trim() || "일정",
    query: input.query.trim() || name,
    note: input.note.trim(),
    tags: input.tagsInput.split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 10),
    booked: input.booked,
    free: input.free,
  };
}

function clampIndex(index: number, total: number) {
  return Math.max(0, Math.min(index, total - 1));
}

export function getStopOrderPreview(
  stops: readonly Stop[],
  stopId: string,
  draftIndex?: number,
): { index: number; total: number; previous: Stop | null; next: Stop | null } | null {
  const current = stops.findIndex((stop) => stop.id === stopId);
  if (current === -1) return null;
  const index = clampIndex(draftIndex ?? current, stops.length);
  const neighbors = stops.filter((stop) => stop.id !== stopId);
  return {
    index,
    total: stops.length,
    previous: neighbors[index - 1] ?? null,
    next: neighbors[index] ?? null,
  };
}

export function buildStopEditOps(
  day: Day,
  original: Stop,
  values: StopFormValues,
  toIndex?: number,
): OpInput[] {
  const current = day.stops.findIndex((stop) => stop.id === original.id);
  if (current === -1) throw new Error("수정할 장소를 찾을 수 없습니다.");
  const before = normalizeStopFormValues({
    ...original,
    tagsInput: original.tags.join(", "),
    booked: Boolean(original.booked),
    free: Boolean(original.free),
  });
  const patch: StopPatch = {};
  for (const key of ["time", "name", "category", "query", "note"] as const) {
    if (values[key] !== before[key]) patch[key] = values[key];
  }
  for (const key of ["booked", "free"] as const) {
    if (values[key] !== before[key]) patch[key] = values[key];
  }
  if (values.tags.length !== before.tags.length || values.tags.some((tag, i) => tag !== before.tags[i])) {
    patch.tags = values.tags;
  }

  const ops: OpInput[] = [];
  if (Object.keys(patch).length) {
    ops.push({ op: "update_stop", dayId: day.id, stopId: original.id, patch });
  }
  const index = clampIndex(toIndex ?? current, day.stops.length);
  if (index !== current) {
    ops.push({ op: "move_stop", dayId: day.id, stopId: original.id, toIndex: index });
  }
  return ops;
}

export function getStopDropIndex(stops: readonly Stop[], activeId: string, overId: string | null): number | null {
  if (overId === null || activeId === overId || !stops.some((stop) => stop.id === activeId)) return null;
  const index = stops.findIndex((stop) => stop.id === overId);
  return index < 0 ? null : index;
}

export type StopGeocodePlan = {
  shouldGeocode: boolean;
  queryChanged: boolean;
  item: { id: string; query: string; destination?: string } | null;
};

/** Decides whether saving a Stop in StopDialog needs server geocoding and whether stale coords must clear on miss. */
export function buildStopSaveGeocodePlan(params: {
  mode: "add" | "edit";
  original?: Stop | null;
  values: StopFormValues;
  destination?: string;
}): StopGeocodePlan {
  const { mode, original, values, destination } = params;
  const query = values.query || values.name;
  if (!query) return { shouldGeocode: false, queryChanged: false, item: null };

  if (mode === "add" || !original) {
    return {
      shouldGeocode: true,
      queryChanged: false,
      item: { id: "draft", query, destination },
    };
  }

  const prevQuery = original.query.trim() || original.name.trim();
  const queryChanged = query !== prevQuery;
  const missingCoords = !hasCoords(original);

  if (!queryChanged && !missingCoords) {
    return { shouldGeocode: false, queryChanged: false, item: null };
  }

  return {
    shouldGeocode: true,
    queryChanged,
    item: { id: original.id, query, destination },
  };
}

const GEOCODE_CHUNK_SIZE = 20;

export type GeocodeBatchResponse = {
  ok: boolean;
  status: number;
  results: Array<{ id: string; lat: number | null; lng: number | null }>;
  error?: string;
};

/** Sends place queries to POST /api/geocode in chunks of up to 20 and reports HTTP/network status. */
export async function requestGeocodeBatchDetailed(
  items: ReadonlyArray<{ id: string; query: string; destination?: string }>,
  fetchImpl: typeof fetch = fetch,
): Promise<GeocodeBatchResponse> {
  if (items.length === 0) return { ok: true, status: 200, results: [] };
  const results: Array<{ id: string; lat: number | null; lng: number | null }> = [];
  let lastStatus = 200;

  try {
    for (let i = 0; i < items.length; i += GEOCODE_CHUNK_SIZE) {
      const chunk = items.slice(i, i + GEOCODE_CHUNK_SIZE);
      const res = await fetchImpl("/api/geocode", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items: chunk }),
      });
      lastStatus = res.status;
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: unknown } | null;
        const error =
          typeof errBody?.error === "string" && errBody.error.trim()
            ? errBody.error.trim()
            : undefined;
        return { ok: false, status: res.status, results: [], ...(error ? { error } : {}) };
      }
      const data = (await res.json()) as {
        results?: Array<{ id?: string; lat?: number | null; lng?: number | null }>;
      } | null;
      if (!data || !Array.isArray(data.results)) {
        return { ok: false, status: 0, results: [] };
      }
      for (const r of data.results) {
        if (typeof r?.id !== "string") continue;
        results.push({
          id: r.id,
          lat:
            typeof r.lat === "number" && Number.isFinite(r.lat) && Math.abs(r.lat) <= 90
              ? r.lat
              : null,
          lng:
            typeof r.lng === "number" && Number.isFinite(r.lng) && Math.abs(r.lng) <= 180
              ? r.lng
              : null,
        });
      }
    }
    return { ok: true, status: lastStatus, results };
  } catch {
    return { ok: false, status: 0, results: [] };
  }
}

/** Sends a batch of place queries to POST /api/geocode and returns sanitized coordinate hits. */
export async function requestGeocodeBatch(
  items: ReadonlyArray<{ id: string; query: string; destination?: string }>,
  fetchImpl: typeof fetch = fetch,
): Promise<Array<{ id: string; lat: number | null; lng: number | null }>> {
  return (await requestGeocodeBatchDetailed(items, fetchImpl)).results;
}
