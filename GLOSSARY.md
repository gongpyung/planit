# Planit

Multi-trip travel itinerary planner with AI-assisted research and collaborative trip editing.

## Language

**Color mode**:
The light/dark choice (`system`, `light`, `dark`). Stored per device in `localStorage`, applied as `data-color-mode` on `<html>`, and not stored on a trip; independent of **Theme preset**. (User-facing button copy says `테마: …` by product decision; code and docs use **Color mode**.)
_Avoid_: "theme" (that means **Theme preset**)

**Theme preset**:
The per-trip accent palette (`airbnb`, `harbour`, `sakura`, `ocean`, `forest`, `sunset`, `monochrome`), stored on the trip and applied as `data-theme`. Independent of **Color mode**.
_Avoid_: "theme" alone when **Color mode** could be meant

**Day**:
A single dated schedule section within a trip containing an ordered list of **Stop** entries and a travel mode.
_Avoid_: "date" when the schedule container is meant

**Stop**:
A single place or activity entry within a **Day** (UI copy: `장소`), carrying optional free-text time, category, note, tags, and visited state.
_Avoid_: "event", "item" when **Stop** is meant

**Manual order**:
The authoritative sequence of **Stop** entries within a **Day**, controlled explicitly by user reordering or explicit placement and independent of each **Stop**'s free-text time label. Creating a **Stop** without an explicit position defaults to time-based placement, whereas editing a **Stop**'s time never re-sorts **Manual order**.
_Avoid_: "auto-sort", "time sort"

**Chat thread**:
A named, resumable AI assistant conversation scoped to a single trip (UI copy: `대화`; history view: `대화 기록`). Starting a new **Chat thread** preserves earlier threads in history with an isolated AI context, and existing threads are removed only by explicit per-thread deletion.
_Avoid_: "chat session", "conversation", "chat room"
