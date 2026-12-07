import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import type { Stop } from "@/lib/types";

export function stopKeyboardCoordinates(stops: readonly Stop[]): KeyboardCoordinateGetter {
  return (event, { active, context, currentCoordinates }) => {
    if (event.code !== "ArrowUp" && event.code !== "ArrowDown") return;
    event.preventDefault();

    const { over, collisionRect, droppableRects } = context;
    const index = stops.findIndex((stop) => stop.id === (over?.id ?? active));
    if (index < 0 || !collisionRect) return;
    const neighbor = stops[index + (event.code === "ArrowDown" ? 1 : -1)];
    if (!neighbor) return;
    const target = droppableRects.get(neighbor.id);
    if (!target) return;

    // Match closestCenter even when the dragged Stop is taller than its neighbor.
    return { x: currentCoordinates.x, y: target.top + (target.height - collisionRect.height) / 2 };
  };
}
