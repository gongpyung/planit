# Planit

Multi-trip travel itinerary planner with AI-assisted research and collaborative trip editing.

## Language

**Color mode**:
The light/dark choice (`system`, `light`, `dark`). Stored per device in `localStorage`, applied as `data-color-mode` on `<html>`, and not stored on a trip; independent of **Theme preset**. (User-facing button copy says `테마: …` by product decision; code and docs use **Color mode**.)
_Avoid_: "theme" (that means **Theme preset**)

**Theme preset**:
The per-trip accent palette (`airbnb`, `harbour`, `sakura`, `ocean`, `forest`, `sunset`, `monochrome`), stored on the trip and applied as `data-theme`. Independent of **Color mode**.
_Avoid_: "theme" alone when **Color mode** could be meant
