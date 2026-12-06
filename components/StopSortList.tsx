"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor,
  useDndContext, useSensor, useSensors, type CollisionDetection,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { getStopDropIndex } from "@/lib/stopOrder";
import type { Stop } from "@/lib/types";

function MeasureAfterMapClose() {
  const { active, measureDroppableContainers } = useDndContext();
  const activeId = active?.id;
  useLayoutEffect(() => {
    if (activeId == null) return;
    const frame = requestAnimationFrame(() => measureDroppableContainers([]));
    return () => cancelAnimationFrame(frame);
  }, [activeId, measureDroppableContainers]);
  return null;
}

export function StopSortList({ stops, enabled, onDragStart, onReorderStop, renderOverlay, children }: {
  stops: readonly Stop[];
  enabled: boolean;
  onDragStart: () => void;
  onReorderStop: (stopId: string, toIndex: number) => void;
  renderOverlay: (stop: Stop) => ReactNode;
  children: ReactNode;
}) {
  const contextId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const activeStop = stops.find((stop) => stop.id === activeId);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 6 },
      bypassActivationConstraint: ({ activeNode, event }) =>
        event.target instanceof Node && !!activeNode.activatorNode.current?.contains(event.target),
    }),
    useSensor(KeyboardSensor, {
      keyboardCodes: { start: ["Space", "Enter"], end: ["Space", "Enter"], cancel: ["Escape", "Tab"] },
      coordinateGetter: (event, args) => {
        if (event.code === "ArrowUp" || event.code === "ArrowDown") return sortableKeyboardCoordinates(event, args);
      },
    }),
  );
  const collide: CollisionDetection = (args) => {
    const point = args.pointerCoordinates;
    if (point) {
      const bounds = listRef.current?.getBoundingClientRect();
      if (
        !bounds || point.x < bounds.left || point.x > bounds.right ||
        point.y < bounds.top || point.y > bounds.bottom
      ) return [];
    }
    return closestCenter(args);
  };
  const list = <div ref={listRef} className="stop-list">{children}</div>;
  if (!enabled) return list;

  function position(id: string | number) {
    return `${stops.findIndex((stop) => stop.id === id) + 1} / ${stops.length}`;
  }
  return (
    <DndContext
      id={contextId}
      sensors={sensors}
      modifiers={[restrictToVerticalAxis]}
      collisionDetection={collide}
      accessibility={{
        screenReaderInstructions: { draggable: "스페이스 또는 엔터로 장소를 집고, 위아래 화살표로 이동하세요. 스페이스 또는 엔터로 놓거나 Escape 또는 Tab으로 취소하세요." },
        announcements: {
          onDragStart: ({ active }) => `${stops.find((stop) => stop.id === active.id)?.name} 장소를 집었습니다. 현재 순서 ${position(active.id)}.`,
          onDragOver: ({ over }) => over ? `놓을 순서 ${position(over.id)}.` : "목록 밖입니다.",
          onDragEnd: ({ over }) => over ? `순서 ${position(over.id)}에 놓았습니다.` : "순서를 변경하지 않았습니다.",
          onDragCancel: ({ active }) => `이동을 취소했습니다. 현재 순서 ${position(active.id)}.`,
        },
      }}
      onDragStart={({ active }) => {
        setActiveId(String(active.id));
        onDragStart();
      }}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={({ active, over }) => {
        setActiveId(null);
        const id = String(active.id);
        const index = getStopDropIndex(stops, id, over ? String(over.id) : null);
        if (index !== null) onReorderStop(id, index);
      }}
    >
      <MeasureAfterMapClose />
      <SortableContext items={stops.map((stop) => stop.id)} strategy={verticalListSortingStrategy}>
        {list}
      </SortableContext>
      <DragOverlay className="stop-drag-overlay" dropAnimation={null}>
        {activeStop ? renderOverlay(activeStop) : null}
      </DragOverlay>
    </DndContext>
  );
}
