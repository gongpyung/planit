import { closestCenter } from "@dnd-kit/core";
import { stopKeyboardCoordinates } from "@/lib/stopKeyboard";
import { expect, it } from "vitest";
import { buildStopEditOps, getStopDropIndex, getStopOrderPreview, normalizeStopFormValues } from "@/lib/stopOrder";
import type { Day } from "@/lib/types";

const unchanged = {
  time: "09:00", name: "장소", category: "관광", query: "검색어", note: "메모",
  tags: ["A", "B"], booked: true, free: true,
};
const day: Day = {
  id: "day", date: "2026-12-17", title: "", summary: "", travelMode: "walking",
  stops: ["a", "b", "c"].map((id) => ({ ...unchanged, id })),
};
const original = day.stops[1];

it("previews draft neighbors against the current Day without changing its order", () => {
  expect(getStopOrderPreview(day.stops, "b")).toEqual({
    index: 1, total: 3, previous: day.stops[0], next: day.stops[2],
  });
  expect(getStopOrderPreview(day.stops, "b", 0)).toEqual({
    index: 0, total: 3, previous: null, next: day.stops[0],
  });
  expect(getStopOrderPreview(day.stops.slice(0, 2), "b", 8)).toEqual({
    index: 1, total: 2, previous: day.stops[0], next: null,
  });
  expect(getStopOrderPreview([original], "b", 0)).toEqual({
    index: 0, total: 1, previous: null, next: null,
  });
  expect(getStopOrderPreview(day.stops, "removed", 1)).toBeNull();
  expect(day.stops.map((stop) => stop.id)).toEqual(["a", "b", "c"]);
});

it("emits only edited fields and changed positions, with the move last", () => {
  const update = { op: "update_stop", dayId: day.id, stopId: "b", patch: { name: "새 이름" } };
  const move = { op: "move_stop", dayId: day.id, stopId: "b", toIndex: 2 };
  expect(buildStopEditOps(day, original, unchanged, 1)).toEqual([]);
  expect(buildStopEditOps(day, original, unchanged, 2)).toEqual([move]);
  expect(buildStopEditOps(day, original, { ...unchanged, name: "새 이름" })).toEqual([update]);
  expect(buildStopEditOps(day, original, { ...unchanged, name: "새 이름" }, 2)).toEqual([update, move]);
  expect(buildStopEditOps(day, original, unchanged, 8)).toEqual([move]);
  expect(() => buildStopEditOps({ ...day, stops: [day.stops[0]] }, original, unchanged, 0))
    .toThrow("수정할 장소를 찾을 수 없습니다.");
});

it("leaves legacy fields untouched when submitting their displayed values", () => {
  const { booked, free, ...fields } = original;
  const legacy = { ...fields, query: "", tags: ["A, B"] };
  const submitted = normalizeStopFormValues({
    ...legacy, tagsInput: "A, B", booked: false, free: false,
  });
  expect(submitted).toEqual({ ...unchanged, query: "장소", booked: false, free: false });
  expect(buildStopEditOps({ ...day, stops: [legacy] }, legacy, submitted)).toEqual([]);
});

it("preserves deliberate clears and tag order changes", () => {
  const clears = { note: "", tags: [], booked: false, free: false };
  for (const patch of [clears, { tags: ["B", "A"] }]) {
    expect(buildStopEditOps(day, original, { ...unchanged, ...patch })).toEqual([
      { op: "update_stop", dayId: day.id, stopId: "b", patch },
    ]);
  }
});

it("trims entries, falls back to the name and default category, and caps tags", () => {
  expect(normalizeStopFormValues({
    ...unchanged, name: " 장소 ", query: " ", category: "", note: " 메모 ", time: " 09:00 ",
    tagsInput: " A, ,B,C,D,E,F,G,H,I,J,K ",
  })).toEqual({ ...unchanged, category: "일정", query: "장소", tags: "ABCDEFGHIJ".split("") });
});

it("drops only on a different Stop in the same current Day", () => {
  expect(getStopDropIndex(day.stops, "a", "c")).toBe(2);
  expect(getStopDropIndex(day.stops, "c", "a")).toBe(0);
  expect(getStopDropIndex(day.stops, "b", "b")).toBeNull();
  expect(getStopDropIndex(day.stops, "b", null)).toBeNull();
  expect(getStopDropIndex(day.stops, "b", "other-day-stop")).toBeNull();
  expect(getStopDropIndex(day.stops, "deleted-stop", "a")).toBeNull();
});

it("moves one Stop per vertical arrow across unequal heights and consumes arrows at both ends", () => {
  const coordinates = stopKeyboardCoordinates(day.stops);
  const rect = (top: number, height: number) => ({
    top, height, bottom: top + height, left: 0, right: 300, width: 300,
  });
  const droppableRects = new Map([["a", rect(0, 400)], ["b", rect(400, 100)], ["c", rect(500, 100)]]);
  const active = { id: "a" };
  let over: { id: string } | null = null;
  let collisionRect = rect(0, 400);
  function press(code: string) {
    const event = Object.assign(new Event("keydown", { cancelable: true }), { code });
    const next = coordinates(event as KeyboardEvent, {
      active: active.id, currentCoordinates: { x: 0, y: collisionRect.top },
      context: { over, collisionRect, droppableRects },
    } as unknown as Parameters<typeof coordinates>[1]);
    expect(event.defaultPrevented).toBe(true);
    if (!next) return over?.id ?? active.id;
    collisionRect = rect(next.y, collisionRect.height);
    const [hit] = closestCenter({
      active, collisionRect, droppableRects, droppableContainers: day.stops, pointerCoordinates: null,
    } as unknown as Parameters<typeof closestCenter>[0]);
    over = { id: String(hit.id) };
    return over.id;
  }
  expect(press("ArrowDown")).toBe("b");
  expect(press("ArrowDown")).toBe("c");
  expect(press("ArrowDown")).toBe("c");
  expect(press("ArrowUp")).toBe("b");
  expect(press("ArrowUp")).toBe("a");
  expect(press("ArrowUp")).toBe("a");
});
