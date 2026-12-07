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
