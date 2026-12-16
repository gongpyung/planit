# Planit Design System

This is the source of truth for Planit UI work. The system is Airbnb-inspired, not an Airbnb clone: do not use Airbnb logos, wordmarks, proprietary font files, trademarked assets, or brand copy. Adapt the product principles to this Next.js 15, Supabase, and Gemini AI multi-trip travel planner.

## 1. Atmosphere & Identity

Planit should feel like a calm trip-planning workspace: bright, personal, tactile, and ready to use while traveling. The page opens on a white canvas with confident trip information and a real destination photo nearby. The photo should breathe as media, never carry primary text.

The product personality is "organized travel companion": lightweight enough for mobile use, dense enough for repeated itinerary scanning, and warm enough for a couple or small group trip. Avoid marketing-page drama, gradient backgrounds, decorative blobs, and oversized empty cards.

## 2. Color

Use neutrals first. Rausch is an accent for decisive active states and primary actions, not a page-wide wash.

| Token | Value | Use |
| --- | --- | --- |
| Canvas White | `#ffffff` | Page background and primary surfaces |
| Soft Cloud | `#f7f7f7` | Subtle bands, inactive controls, map placeholders |
| Cloud | `#f2f2f2` | Hover fills and low-priority separators |
| Ink | `#222222` | Main text |
| Fog | `#717171` | Secondary text |
| Hairline | `#dddddd` | Borders and row dividers |
| Ash | `#b0b0b0` | Disabled or quiet affordances |
| Rausch | `#ff385c` | Active borders, active stop indicator, non-text accent |
| Deep Rausch | `#e00b41` | Hover/focus pressed accent and `--accent-fill` (≥4.5:1 contrast with white text) |
| Blush | `#fff0f3` | Selected soft backgrounds |
| Info Blue | `#006c9f` | Route and external-map links when not primary, return flight accents |
| Info Blue Soft | `#eef6fb` | Soft fill for return-flight labels and informational surfaces |
| Status Green | `#008a05` | Completed/free positive state |
| Status Green Soft | `#eef8ef` | Positive tag fill |
| Status Amber | `#b35c00` | General tags and planning notes |
| Status Amber Soft | `#fff5ea` | General tag fill |

Legacy theme presets may remain available for old trips, but the default product theme is `airbnb`. New colors must be added here before use. Primary accent-filled buttons and badges with `--on-accent` text use `--accent-fill` (`var(--accent-dark)`) and `--accent-fill-hover` so contrast reaches ≥4.5:1. Passive chrome stays quiet while content anchors stay crisp: `.day-number` uses `--ink`/`--on-ink`, `.stop-time` uses `--ink` at rest and `--accent-ink` on the active stop, repeating checklist `필수` badges use `--warning-soft`/`--warning`, and keyboard focus outlines use `2px solid var(--accent)`.

Legacy preset accent values are intentionally preserved for old trips: harbour `#007c75`, `#005f5a`, `#eef7f4`, `#2f5f98`; sakura `#e8435a`, `#c33147`, `#ffefee`; ocean `#0891b2`, `#0e7490`, `#ecfeff`; forest `#16a34a`, `#15803d`, `#ecfdf5`; sunset `#ea580c`, `#c2410c`, `#fff7ed`; monochrome `#4b5563`, `#374151`, `#f3f4f6`.

## 3. Typography

Use `Pretendard Variable` (dynamic subset) with Korean system-font fallbacks:

```css
font-family: "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont,
  system-ui, "Segoe UI", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif;
```

Do not import proprietary typefaces. Keep letter spacing at `0` on all body, small, and panel text (including `ChatPanel`), reserving `-0.02em` / `-0.015em` only for large display headings (`h1`, `.chat-empty__heading`). Use global `word-break: keep-all; overflow-wrap: anywhere;` for Korean wrapping, 3 CJK weight tiers (`400`, `500/600`, `700` — avoid `800/900`), and `font-variant-numeric: tabular-nums` on times, durations, ratings, and counts. Use clear hierarchy:

- Page title: 40px desktop (`2.5rem`), 28px mobile (`1.75rem`), 1.16 line-height, weight `700`.
- Section title: 22-24px, weight `700`.
- Card title/place name: 16-18px, weight `600`.
- Body and notes: 14-15px, weight `400`.
- Micro labels and chips: 12-13px, weight `500-600`, never tiny.

## 4. Spacing & Layout

Use a 4px/8px spacing system: `4`, `8`, `12`, `16`, `20`, `24`, `32`, `40`, `48`, `64`. Hierarchical radius tokens ensure clear visual separation between controls, cards, panels, and pills: `--radius-xs: 6px`, `--radius-inner: 8px`, `--radius-control: 10px` (action buttons, inputs, selects), `--radius-card: 12px` (cards, inner blocks `8px`), `--radius-panel: 16px` (panels, modals, menus, toasts), `--radius-media: 16px`, and `--radius-pill: 999px` (filter chips, status badges/tags, circular buttons, AI composer capsule).

Desktop layout is a three-column planner: day controls, itinerary, sticky place/map panel. Tablet collapses the map under the header but keeps the sticky panel useful. Mobile hides the desktop map panel and uses inline maps under selected stops.

Fixed-format controls need stable dimensions: day buttons, chips, visited toggles, route buttons, map iframes, and inline maps must not resize unpredictably on hover or state changes. Touch targets must be at least 44px.

## 5. Components

Trip chrome: white-canvas header with destination/dates eyebrow, title, hotel line, non-interactive `.trip-summary-strip` (`36px` min-height, `--surface-soft` fill, `--radius-inner`), and rounded destination photo. Primary text must never sit over the photo. Redundant English uppercase eyebrows above Korean section headings are omitted.

Summary strip: quiet inline metadata strip with short chips (`3박 4일`, `31개 장소`, optional `지난 여행`) in `--ink` text over `--surface-soft`.

Day navigation: segmented vertical rail (`14px` radius, `10px` inner buttons) on desktop, horizontal sticky rail on mobile. Active state uses `--accent-fill` with `--on-accent` text.

Day card: repeated itinerary unit with `12px` radius, Hairline border, white surface, compact header (with `--ink` / `--on-ink` `.day-number` badge), and row dividers. Do not add heavy shadows to repeated day cards.

Stop row: time column (`--ink` at rest, `--accent-ink` when active, `tabular-nums`), place name, category chip, note, tags, and a 44px visited control. Active rows use a narrow Rausch indicator and Blush background.

Visited control: 44px circular button with Lucide `check` icon, visible focus, and pressed states. It must update `aria-pressed` and preserve `localStorage` behavior.

Place/map panel: sticky elevated panel with `16px` radius, Hairline border, three-layer elevation, selected place details (no below-map `.map-actions` button block), and either the **Day route** Leaflet canvas (with `전체 맞춤` and `크게 보기` controls) when viewing a Day overview or a single-place Google Maps `iframe` (with a `루트 지도` button to return to the **Day route**, omitting redundant toolbar `Google Maps` links on iframes) when a **Stop** is selected.

Inline mobile map: inserted below the active stop, framed as a compact place panel showing that **Stop**'s single-place Google Maps `iframe` (`220px` height) with a clear `닫기` close button and 44px targets (no `.inline-map__actions` / `전체 루트 크게 보기` / redundant toolbar `Google Maps` link or below-map `.map-actions` button block).

Print: remove map/media/actions/filter chrome and leave a clean readable itinerary.

## 6. Motion & Interaction

Use a single easing curve (`--ease-out: cubic-bezier(0.22, 1, 0.36, 1)`) and short transitions (120-180ms for color, border, opacity, transform). Do not transition layout properties (`width`, `padding-right`) — e.g. progress bars animate via `transform: scaleX()` — and avoid hover `translateY` lifts or gradient text shimmer. Respect `prefers-reduced-motion: reduce` by disabling transitions, animations, and smooth scrolling.

Focus states must be visible (`2px solid var(--accent)`) on all interactive controls. Hover cannot be the only signal. State changes must not shift layout.

## 7. Depth & Surface

Default surfaces are flat white with Hairline borders. Repeated itinerary cards stay mostly flat. Use elevation only for sticky or floating surfaces: top navigation rails, summary/search pill, and the map/place panel.

The approved elevated shadow is a three-layer stack based on Ink opacity. If another shadow is needed, add it here first and explain which component owns it.

## Future Work Rules

- Read this file before changing UI, DOM structure, CSS, visual copy, manifest colors, or print styles.
- Update this file before adding a new token, component, state, breakpoint, or motion pattern.
- Stack is Next.js 15 App Router, TypeScript, Supabase Postgres, and `@google/genai`. Prefer well-established, widely adopted libraries for complex UI or interaction patterns instead of hand-rolling them, keeping styling aligned with the semantic design tokens in this document.
- Keep trip data backward-compatible across imports and stored revisions (`coerceTrip` / `Trip` schema), keeping `airbnb` as the default theme and preserving the 6 legacy theme presets. Color mode (`data-color-mode`) is a separate axis from the trip theme preset (`data-theme`); never reuse one for the other.
- Preserve day navigation/filters, stop selection/deep links, visited state, Google Maps links/iframes, mobile inline maps, and print output.

## 8. Multi-Trip, Auth & Pickle-Style AI Panel Extensions (v2)

- **Top Utility Bar:** Single-row white bar (`#ffffff`, bottom `1px solid #dddddd` Hairline) above the hero header holding trip switcher pills (`🇯🇵 삿포로 (26.12)`, `🇦🇺 시드니 (26.05)`), `+ 새 여행`, editor tools (`편집`, `복제`, `삭제`, `공유`, `되돌리기`), Lucide `lock`/`unlock` edit-mode button (`편집 모드` / `편집 중`), and `AI 채팅` toggle (`messageSquare` icon). Never overlay utility buttons on top of the destination photo.
- **Modals & Toast:** White `#ffffff` surface, `16px` radius, three-layer Ink shadow stack (`rgba(34, 34, 34, ...)`), `1px solid #dddddd` footer divider. Standard modals use `radix-ui` `Dialog` (`Escape` and backdrop dismiss); destructive delete confirmations use `radix-ui` `AlertDialog` (backdrop dismiss disabled, initial focus on `취소`); notifications use `radix-ui` `Toast` (hover/focus auto-dismiss pause, downward swipe dismiss).
- **Right AI Agent Panel (`≥1280px` docked `400px` default / resizable; `721px–1279px` resizable slide-over drawer; `≤720px` full-width drawer + `48px` FAB):**
  - **Horizontal Resize & Persistence (`≥721px`):** Users can resize the panel by dragging `.chat-panel__resize-handle` (`12px` invisible hit target straddling the left border, `cursor: col-resize`, `touch-action: none`, `role="separator"`, `aria-orientation="vertical"`, hidden when closed, on `≤720px`, and in `@media print`) or via keyboard (`ArrowLeft`/`ArrowRight` ±`24px`, `Shift` ±`64px`, `Home`/`End` min/max, `Enter`/`0` reset). At rest, the handle leaves only the `1px solid var(--line-soft)` border visible; hover displays a `2px` `--line-strong` line; keyboard `:focus-visible` and active drag highlight with `2px` `--accent` (plus `0 0 0 2px var(--accent-soft)` focus halo). Double-clicking the handle resets width to `400px`. Width bounds are `320px` minimum to `min(760px, 55vw)` on desktop docked (`≥1280px`) and `min(760px, calc(100vw - 64px))` in drawer mode (`721px–1279px`). Active drags set `body[data-chat-resizing="true"]` (disabling `iframe` pointer events, selection, and `.chat-panel` transition) and `Escape` cancels an in-progress drag back to the pre-drag width without closing the panel. User preference is persisted device-wide in `localStorage["planit:chat-panel-width"]` (removed when equal to `400px`), synced across tabs via `storage`, and clamped non-destructively when the viewport shrinks.
  - **Seamless Header (`52px` min-height):** Translucent white (`var(--surface-glass)`, `backdrop-filter: blur(12px)`) with no bottom divider line, displaying the active **Chat thread** title (falling back to the active trip title on an empty draft, or `AI 어시스턴트`) at `15px` `font-weight: 600` (`letter-spacing: 0`, single-line ellipsis) and three `44×44px` circular ghost icon actions (`history` for thread list, `edit` for new thread, `close` for collapse) with `aria-label` and `title`. Both `history` and `edit` disable while streaming.
  - **Opening and Restoring Chat:** The first panel opening after a page load or refresh shows an empty draft while the saved history loads. Closing and reopening the panel restores the current trip's most recently updated **Chat thread**. If a turn is still streaming for that trip, reopening shows its progress.
  - **In-Panel Chat History View (`대화 기록`):** Clicking `history` swaps the `ChatPanel` body in place (no nested modal) to a trip-scoped **Chat thread** list ordered by latest activity, replacing the header left side with a `44×44px` `arrowLeft` back button + `대화 기록` title and hiding the composer. Each `.chat-history__item` row shows a 2-line clamped title, relative/date timestamp, message count, active-thread highlight (`var(--surface-soft)` with `var(--accent)` accent bar/badge), and a `44×44px` `⋯` `radix-ui` `DropdownMenu` (`.chat-history__menu`, popper `z-index: 70`) containing `이름 변경` and danger `삭제`. Choosing `이름 변경` switches the row into an inline `<input>` (`16px` on `≤720px` mobile to prevent iOS Safari zoom) with `Enter`/confirm save and `Escape`/cancel restore; choosing `삭제` opens `ConfirmDialog` (`AlertDialog`, `z-index: 80/81`). Loading uses `ChatHistorySkeleton`. A rename failure appears inline on the editing row and keeps the draft available for retry.
  - **History Lookup and Retry:** While restoring or selecting a saved **Chat thread**, the composer keeps the typed text and disables sending. When restoring the panel fails, show the inline error and an accessible `다시 시도` button using the existing secondary control style. A failed selection keeps the history view and its focused row available for retry.
  - **Minimalist Empty State:** Centered heading (`무엇을 도와드릴까요?`, `22px`, `font-weight: 600`), quiet 1-line subtitle (`장소 검증부터 동선 정리까지 일정에 바로 반영해 드려요.`), and centered wrapping borderless Cloud (`#f2f2f2`) pill chips (`min-height: 44px`, `999px` radius, compact icon + short label).
  - **Borderless Prose & Soft Neutral User Pill:** Right-aligned borderless soft neutral user pill (`#f2f2f2` Cloud fill, `16px` radius, `12px 16px` padding, `max-width: 82%`, `font-weight: 400`, `#222222` Ink text); borderless assistant Markdown prose (`15px`, `1.7` line-height, `letter-spacing: 0`, calibrated `400/600` weights, borderless soft inline code, editorial underlined links, optional streaming caret) while preserving `pre-wrap` for user pills.
  - **Quiet Inline Activity & Overlapping-Dot Source Pill (`ActivityFeed` & `PlaceCardView`):** Default-collapsed borderless quiet inline `ActivityFeed` disclosure (`min-height: 44px`, muted medium label, live Rausch dot pulsing via opacity only while running, completion summary `조사 N단계 완료 · 출처 M건`, rotating chevron; fallback step icon `compass`). Default-collapsed `PlaceCardView` renders as a borderless soft Cloud (`#f2f2f2`) pill (`min-height: 44px`, `999px` radius) with overlapping provider dots (`N` green, `G` blue, `P` Rausch) and summary text (`검증된 장소 N곳 · 출처 M건`). When expanded, `.refs-drawer__body` displays borderless flat Soft Cloud (`#f7f7f7`) `12px`-radius place cards (name, rating in `tabular-nums`, concise hours/address, `44×44px` tap-target circular white `↗` map link) and matching borderless flat `#f7f7f7` horizontal `.source-card` tiles (`12px` radius, `12px 16px` padding, `min-height: 68px`) using fluid `flex: 1 0 152px` sizing so 1–2 sources align edge-to-edge with `.place-card` and 3+ sources scroll horizontally at `≥152px` per card.
  - **Monochrome-First HITL Cards (`ClarificationCard` & `ProposalCard`):** `16px` radius, `1px solid rgba(34, 34, 34, 0.08)`, whisper shadow (`0 2px 10px rgba(34, 34, 34, 0.03)`). `ClarificationCard` uses borderless Cloud (`#f2f2f2`) pill options (`44px` min-height) and soft capsule free-text input. `ProposalCard` displays summary, Soft Cloud (`#f7f7f7`) grouped op rows (`8px` radius) with `20px` circular diff badges (`+`, `~`, `-`, `↕`), solid Ink `#222222` `[일정에 적용하기]` CTA (`10px` radius, `44px` min-height), and borderless text `[건너뛰기]`. Applied state renders Lucide `check` `일정에 반영됨`. The card and its toast offer `되돌리기` while the applied change is the latest trip version. Applying briefly highlights touched itinerary rows in Blush `#fff0f3`.
  - **Floating Capsule Composer & Stop Action:** Soft bottom fade over a single borderless Cloud (`#f2f2f2`) capsule (`24px` radius, `:has(.chat-panel__input:focus-visible)` accessible keyboard focus ring) containing a borderless auto-growing `textarea` (`44px`–`140px`, placeholder `"일정이나 장소에 대해 물어보세요"`) and a `44×44px` touch-target action button housing a `36px` circular Ink `#222222` (`arrowUp` / `stop`) pill (disabled state `#d4d4d8` with white icon).
- **Breakpoints & `.app-shell` Container Responsiveness:** Desktop `≥1280px` (docked AI panel pushes `.app-shell` via `padding-right: var(--chat-panel-width, 400px)`; `.app-shell` sets `container-type: inline-size; container-name: app-shell;` so `@container app-shell` adapts inside `@media screen and (min-width: 1280px)` as the panel widens: `≤1060px` wraps utility bar and narrows `.planner` map column to `300px–360px`, `≤860px` stacks `.trip-header__content` and lifts `.map-panel` above `.itinerary`, and `≤720px` stacks `.flight-grid`/`.tips-grid`/`.tab-quick-links`), Narrow Desktop `1181px–1279px` (3-column planner + resizable slide-over AI drawer), Tablet `721px–1180px` (stacked `.map-panel` above `.itinerary` per `app/styles/responsive.css` + resizable slide-over AI drawer; utility bar wraps `≤1024px`), Mobile `≤720px` (inline stop map + full-width `100vw` AI drawer; `≤430px` compact scaling).
- **Mobile (`≤720px`) Ergonomics & Layout Contract:**
  - **Viewport & Safe Area:** `viewportFit: "cover"`, dynamic viewport units (`100dvh` with `100vh` fallback) on `.app-shell`, `.chat-panel`, and `.modal-panel`, plus `env(safe-area-inset-*)` padding on fixed bars, FAB, toasts, and sheet footers. Form controls (`input`, `select`, `textarea`) render at `16px` (`1rem`) on mobile to prevent iOS Safari focus zoom, and `.itinerary` / `.day-card` / `.stop-row` carry `scroll-margin-top` so day jumps and deep links clear the sticky day rail.
  - **Mobile Top Utility Bar:** Remains single-row (`trip switcher` with right-edge overflow fade + `lock/unlock` + `⋯` editor overflow menu). Editor actions (`새 여행`, `편집`, `복제`, `공유`, `되돌리기`, `삭제`) collapse into the `⋯` popover menu (`44px` menu items) on `≤720px`, and the redundant top-bar `AI 채팅` button hides in favor of the `48px` `.chat-fab` (with `.toast` anchored above the FAB at `<1280px`).
  - **Mobile Sticky Day Nav & Hero:** `.trip-header` uses compact vertical spacing (`136px–156px` hero media, `36px` summary strip). `.day-nav` docks edge-to-edge (`top: 0`, hairline bottom divider, frosted white background) and auto-centers the active day pill.
  - **Mobile Stop Row & Inline Map:** `.stop-card` stacks time/category above the place title/note so full text width is preserved, while editor `.stop-side` buttons (`수정`, `체크`) stack vertically (`≥44px` targets). Tapping an already-open stop toggles its inline map closed; `.inline-map__frame` uses a `220px` single-place Google Maps `iframe` and `.inline-map__toolbar` holds the stop title and `닫기` button (no `.inline-map__actions` or below-map `.map-actions` block).
  - **Mobile Bottom-Sheet Modals & AI Drawer:** Modals (`Modal`, `StopDialog`, `TripDialog`, `ShareModal`, `PasscodeModal`) dock to the bottom on `≤720px` (`16px 16px 0 0` radius, `92dvh` max height, centered grab handle, safe-area wrapped footer). Mobile AI drawer locks body scroll while open (`<1280px`), uses `overscroll-behavior: contain`, and avoids auto-focusing the composer on coarse-pointer touch devices.

- **Loading Skeleton (`PageSkeleton`, `ChatSkeleton`, `ShareListSkeleton`):** Initial/streaming route loads (`app/loading.tsx`, `app/share/[token]/loading.tsx`, and client retry fallback) render a 1:1 layout-matched `PageSkeleton` reusing `.utility-bar` (optional via `showUtilityBar`), `.trip-header__content` + `.hero-photo`, and the `.planner` grid (`.day-nav`, `.itinerary` with `.section-heading` / `.day-card` `.stop-row` placeholders, and `.map-panel`), so responsive breakpoints (`≤1180px`, `≤720px`, `≤430px`) match the live page and minimize layout shift. `ChatPanel` (`ChatSkeleton`: right-aligned user pill + left-aligned prose lines) and `ShareModal` (`ShareListSkeleton`: `.share-list` / `.share-item` rows) use matching inline skeletons instead of `"불러오는 중..."` text. All skeletons use Cloud (`#f2f2f2`, `var(--surface-muted)`) and Soft Cloud (`#f7f7f7`, `var(--surface-soft)`) `1.4s` shimmer, disable animation under `prefers-reduced-motion: reduce`, hide under `@media print`, and expose `role="status"`, `aria-live="polite"`, and a Korean `aria-label` (with decorative shapes marked `aria-hidden="true"`).

## 9. Color Mode (Light / Dark)

Color mode is independent of the trip theme preset. `data-theme` picks the accent preset per trip; `data-color-mode="light|dark"` on `<html>` picks the neutral palette. Both apply together.

- **Control:** `ColorModeButton`, a 44px icon-only `tool-button` cycling `system` → `light` → `dark`. Icons: monitor (system), sun (light), moon (dark). `aria-label` and `title` read `테마: <현재> — 누르면 <다음>`. It is the last child of `.utility-bar__right` and also appears in `.shared-toolbar` above the header on the read-only share page. Hidden in print.
- **Persistence:** `localStorage["planit:color-mode"]` holds `light` or `dark`; no key means `system`. An inline `<head>` script sets `data-color-mode` before first paint. In `system` mode the OS preference is followed live; other tabs sync via the `storage` event.
- **Print:** Always light. All dark overrides live inside `@media screen`.
- **Accents:** `--accent` and `--accent-dark` keep each preset's value. `--accent-fill` resolves to `var(--accent-dark)` for ≥4.5:1 contrast with `--on-accent` text on accent-filled buttons/pills, with `--accent-fill-hover` for hover states. Exception: with `monochrome` in dark mode, `--accent` is `#9ca3af`, `--accent-dark` is `#d1d5db`, and `--on-accent` is `#121212` because `#4b5563` is unreadable on a dark surface and white text is unreadable on `#9ca3af`/`#d1d5db`. `--accent-ink` is used for accent text on `--surface` and `--accent-soft`, while `--accent-dark` remains the hover fill under `--on-accent`.
- **Soft fills:** In dark mode `--accent-soft`, `--success-soft`, and `--warning-soft` are `color-mix(in srgb, <color> 16%, var(--surface))` so every preset gets a matching tint.
- **Maps:** Google Maps iframes are not recolored. Only their borders and placeholders use tokens.
- **Hero photo:** `filter: brightness(0.85)` in dark. Primary text never sits on the photo.
- **Raw colors:** Component stylesheets use tokens only. Allowed literals: `#03c75a` (Naver dot), `#2563eb` (Google dot), `#ffffff` (text on those dots).

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--bg` | `#ffffff` | `#121212` | Page background |
| `--surface` | `#ffffff` | `#1a1a1a` | Cards, header, modals |
| `--surface-soft` | `#f7f7f7` | `#222222` | Subtle bands, inactive controls |
| `--surface-muted` | `#f2f2f2` | `#2a2a2a` | Hover fills, pills, composer |
| `--ink` | `#222222` | `#f2f2f2` | Main text |
| `--muted` | `#717171` | `#a0a0a0` | Secondary text |
| `--line` | `#dddddd` | `#3a3a3a` | Borders, dividers |
| `--line-strong` | `#b0b0b0` | `#6b6b6b` | Disabled, quiet affordances |
| `--accent-ink` | `var(--accent-dark)` | `color-mix(in srgb, var(--accent) 55%, var(--ink))` | Accent text on surface/soft fills |
| `--accent-fill` | `var(--accent-dark)` | `var(--accent-dark)` | Contrast-safe fill under `--on-accent` text |
| `--accent-fill-hover` | `color-mix(in srgb, var(--accent-dark) 86%, var(--ink))` | `color-mix(in srgb, var(--accent-dark) 88%, var(--ink))` | Hover fill for `--accent-fill` controls |
| `--info` | `#006c9f` | `#5eb8e8` | Route and external-map links |
| `--info-soft` | `#eef6fb` | `color-mix(in srgb, var(--info) 16%, var(--surface))` | Soft fill for return-flight labels |
| `--route-fg` | `var(--info)` | `var(--info)` | Route and external-map links (resets `harbour`'s `#2f5f98` in dark) |
| `--success` | `#008a05` | `#5bc65f` | Completed/free state |
| `--warning` | `#b35c00` | `#f0a04b` | Tags, planning notes |
| `--on-ink` | `#ffffff` | `#121212` | Text on an Ink-filled control |
| `--ink-hover` | `#000000` | `#ffffff` | Hover fill of an Ink-filled control |
| `--ink-disabled` | `#d4d4d8` | `#4a4a4a` | Disabled Ink-filled control |
| `--surface-hover` | `#e8e8eb` | `#34343a` | Chip/toggle hover on Cloud |
| `--surface-focus` | `#ededf0` | `#2f2f33` | Composer focus fill |
| `--surface-glass` | `rgba(255, 255, 255, 0.92)` | `rgba(26, 26, 26, 0.92)` | Frosted AI panel header |
| `--surface-glass-strong` | `rgba(255, 255, 255, 0.96)` | `rgba(26, 26, 26, 0.96)` | Frosted mobile day rail |
| `--line-soft` | `rgba(34, 34, 34, 0.08)` | `rgba(255, 255, 255, 0.1)` | Whisper borders in AI panel |
| `--line-swatch` | `rgba(34, 34, 34, 0.15)` | `rgba(255, 255, 255, 0.3)` | Theme swatch outline |
| `--overlay-modal` | `rgba(34, 34, 34, 0.44)` | `rgba(0, 0, 0, 0.6)` | Modal backdrop |
| `--overlay-drawer` | `rgba(34, 34, 34, 0.36)` | `rgba(0, 0, 0, 0.55)` | AI drawer backdrop |
| `--shadow-subtle` | `0 1px 2px rgba(34, 34, 34, 0.08)` | `0 1px 2px rgba(0, 0, 0, 0.4)` | Repeated cards, small circles |
| `--shadow-toast` | 3-layer Ink stack (`.06/.1/.08`) | 3-layer black stack (`.4/.5/.4`) | Toast |
| `--shadow-whisper` | `0 2px 10px rgba(34, 34, 34, 0.03)` | `0 2px 10px rgba(0, 0, 0, 0.3)` | HITL cards |

## 10. Trip Tabs, D-Day Badge & Companion Views (v3)

All v3 companion stylesheets (`app/styles/tabs.css` and extensions in `responsive.css` / `print.css`) use existing semantic CSS tokens (`var(--...)`) and `color-mix()` only — zero raw hex or `rgb()`/`rgba()` literals. All interactive controls maintain a minimum `44px` touch target, `letter-spacing: 0`, visible focus outlines, and automatic transition disabling under `prefers-reduced-motion: reduce`.

- **Header D-Day Badge (`.trip-title-row`, `.dday-badge`):**
  - Rendered inline beside `<h1>` inside `.trip-title-row` (`display: flex`, `flex-wrap: wrap`, `align-items: center`, `gap: 12px`, `margin-bottom: 12px` desktop / `8px` mobile; `.trip-title-row h1 { margin-bottom: 0; }`).
  - Pill geometry: `min-height: 28px`, `padding: 0 12px`, `border-radius: 999px` (`--radius-pill`), `font-size: 0.82rem`, `font-weight: 600`, `font-variant-numeric: tabular-nums`, `white-space: nowrap`.
  - Semantic tones computed in KST (`Asia/Seoul`):
    - Upcoming (`.is-upcoming`, `D-N`): `--accent-soft` fill, `--accent-ink` text, subtle `--accent` mix border.
    - Departure day (`.is-today`, `D-Day`): `--accent-fill` fill, `--on-accent` text.
    - Ongoing (`.is-ongoing`, `여행 N일차`): `--success-soft` fill, `--success` text, subtle `--success` mix border.
  - Omitted on past or undated trips (`null`) and hidden in `@media print`.
- **Trip Tabs Bar (`.trip-tabs`, `.trip-tabs__inner`, `.trip-tab`, `.trip-tab__meta`):**
  - Full-width `--surface` bar directly beneath `.trip-header` with a `1px solid var(--line)` bottom divider and `min-height: 48px`.
  - `.trip-tabs__inner` aligns to `min(1440px, 100%)` with `32px` (`var(--space-6)`) horizontal padding (`12px` padding and compact `8px` tab padding on `≤720px` so all 4 tabs fit at `390px`).
  - 4 tabs (`role="tablist"`, `role="tab"`, `aria-selected`, roving `tabIndex`, Left/Right/Home/End keyboard navigation): `요약` (`summary`), `일정` (`itinerary`), `팁` (`tips`), `체크리스트` (`checklist`).
  - Each `.trip-tab` (`min-height: 48px`, `16px` inline SVG icon, `0.94rem` `font-weight: 600`, inset focus ring so horizontal overflow never clips focus) highlights `.is-active` with a `2px` bottom `--accent` border and `--accent-ink` text.
  - `체크리스트` displays a compact `.trip-tab__meta` (`done/total`) pill when `total > 0` (`--surface-muted` / `--muted` inactive; `--accent-soft` / `--accent-ink` active).
  - Hidden in `@media print`. `PageSkeleton` includes a matching `.trip-tabs` skeleton strip (`.trip-tabs__skeleton` + `.skeleton--tab` pills) between `.trip-header` and `.planner`.
- **Companion Tab Stage (`.tab-stage`):**
  - Left-axis aligned workspace (`width: min(1440px, 100%)`, `margin: 0 auto`, `padding: 32px 32px 48px` (`var(--space-6)` horizontal) desktop; `.tab-section { max-width: 1080px; }` for comfortable line lengths aligned to `.trip-header` / `.trip-tabs`; `16px 16px calc(88px + env(safe-area-inset-bottom))` at `≤720px`) used by `요약`, `팁`, and `체크리스트` without the desktop map panel. `일정` keeps the existing 3-column `.planner` layout.
  - Shared helpers: `.tab-section` (`gap: 16px`), `.tab-empty` (dashed `--line` border on `--surface-soft`), and `.card-edit-btn` (`min-width: 44px`, `min-height: 44px` `10px`-radius ghost edit trigger, hidden in `@media print`).
- **Summary View Cards (`.flight-grid`, `.flight-card`, `.flight-route`, `.hotel-summary-card`, `.transport-list`, `.transport-card`, `.tab-quick-links`):**
  - **Flights:** 2-column `.flight-grid` on desktop (single column at `≤720px`). Each flat `--surface` `.flight-card` (`1px solid var(--line)`, `12px` radius) holds a header (outbound label pill in `--accent-soft` / `--accent-ink`, return `.is-return` label pill in `--info-soft` / `--info`, airline/flight number, date, edit trigger), a `.flight-route` strip (`8px` radius, `--surface-soft` background with departure/arrival times in `tabular-nums`, airport names, and centered duration/plane arrow flanked by subtle dashed `.flight-route__track` lines tinted by direction), terminal pill, and note.
  - **Stay:** `.hotel-summary-card` (`12px` radius) reads directly from `trip.hotel` (`displayName`/`name`, `address`, `note`) with a `36px` `--accent-soft` / `--accent-ink` `8px`-radius bed icon box, Google Maps external link, and editor `수정` trigger; stacks vertically at `≤720px`.
  - **Transport & Key Info:** `.transport-card` items (`12px` radius) display `--info` `.transport-card__icon`, title, subtitle, `--accent-soft` / `--accent-ink` badge pill, `--surface-soft` tags, bullet list, safe external link, and edit trigger.
  - **Quick Links:** 2-column `.tab-quick-links` strip (single column at `≤720px`) with `44px+` tactile `12px`-radius `.tab-quick-link` jump buttons (`36px` `8px`-radius semantic icon box: `--accent-soft`/`--accent-ink` `.is-itinerary` and `--success-soft`/`--success` `.is-checklist`) to `일정표 보기` and `출발 전 체크리스트`; hidden in `@media print`.
- **Tips View Cards (`.tips-filter`, `.tips-grid`, `.tip-card`, `.tip-badge`):**
  - **Filter Bar:** Uses dedicated `.tips-filter` and `44px` `.tips-filter__chip` controls (`999px` radius). Wraps on desktop and scrolls horizontally on `≤720px`; hidden in `@media print`.
  - **Tip Cards:** 2-column `.tips-grid` on desktop (single column at `≤720px`). `.tip-card` (`12px` radius) surfaces a category micro-pill, semantic `.tip-badge` (`.is-positive` with `--success-soft`/`--success`, `.is-warning` with `--warning-soft`/`--warning`, `.is-accent` with `--accent-soft`/`--accent-ink`, `.is-neutral` with `--surface-muted`/`--ink`), optional `.tip-card__location` chip (`8px` radius) with `--info` `mapPin` icon, bullet list, optional safe external link, and `.card-edit-btn`.
- **Checklist View (`.checklist-progress`, `.checklist-groups`, `.checklist-group`, `.checklist-row`, `.checklist-add`):**
  - **Progress Header:** `.checklist-progress` card (`12px` radius) with completion summary (`done/total 완료 (percent%)`, `--accent-ink` `tabular-nums`, shifting to `--success` via `.is-complete` at 100%), sync status hint, `role="progressbar"` bar (`.checklist-progress__bar` on `--surface-muted` with `--accent` fill animated via `transform: scaleX()`, shifting to `--success` at 100%), and `44px` `.checklist-filter-btn` (`미완료만 보기`).
  - **Grouped Category Cards:** Each `.checklist-group` (`12px` radius) renders a category header + `done/count` pill (shifting to `--success-soft`/`--success` via `.is-complete` when all items are checked) and `.checklist-row` items featuring a `44×44px` circular `.checklist-check` toggle (`aria-pressed`, `--accent-fill` / `--on-accent` when checked, muted strikethrough text via `.is-checked`), optional `필수` pill (`.checklist-essential` in `--warning-soft` / `--warning`), optional note, and `.checklist-row__actions` (`44×44px` edit/delete buttons, wrapping cleanly on `≤720px`).
  - **Inline Edit & Quick Add:** `.checklist-inline-edit` expands in-row for editing `text`, `note`, `category`, and `essential`. `.checklist-add` (group footer) and `.checklist-add--standalone` (new category card) use `44px` `8px`-radius inputs (`1rem` font-size on `≤720px` to prevent iOS focus zoom) and Ink-filled `10px`-radius `.checklist-add__submit` buttons; hidden in `@media print`.
- **Print Overrides (`@media print`):**
  - `.trip-tabs`, `.dday-badge`, `.tab-quick-links`, `.tips-filter`, `.checklist-add`, `.card-edit-btn`, `.checklist-row__actions`, and `.checklist-filter-btn` are hidden (`display: none !important`), while `.tab-stage` cards switch to compact light borders (`1pt solid var(--line)`).

## 11. Stop Drag-and-Drop Reordering & Modal Order Preview (v4)

All v4 stop-reordering styles use existing semantic CSS tokens (`var(--...)`) only and maintain `44px` minimum touch targets, visible keyboard focus outlines, and automatic transition disabling under `prefers-reduced-motion: reduce`.

- **Editor-Only Drag Handle (`.stop-drag-handle`):** Rendered on the leading edge of `.stop-row` only when `canEditTrip` is true (hidden in locked, read-only, shared, and `@media print` views, and disabled when category filtering is active). Uses a `44×44px` minimum touch target with a subtle grip icon (`⋮⋮`) styled in `--muted`/`--line-strong` at rest and `--ink` on hover/focus, `touch-action: none`, and a visible keyboard focus ring.
- **Hybrid Drag Initiation (`@dnd-kit`):** Scoped to within-day reordering (`move_stop`). On desktop, drag activates after `6px` pointer movement on either `.stop-drag-handle` or the `.stop-card` row body (excluding `.stop-side` edit/visited controls), preserving short clicks for stop selection. On mobile/touch, drag activates immediately on `.stop-drag-handle` and after a `250ms` long-press (`tolerance: 6px`) on the `.stop-card` row body so vertical scrolling (`touch-action: pan-y`) remains unobstructed. Starting a drag auto-closes any open mobile `.inline-map`.
- **Drag Visual Feedback & Motion:** Uses `@dnd-kit/sortable` live-shifting siblings with an elevated floating `DragOverlay` row (`--surface`, `1px solid var(--line)`, three-layer Ink shadow stack) and a subtle slot placeholder on the source row (`--accent-soft` tint with a dashed `--accent`/`--line` outline). Transform transitions are disabled under `prefers-reduced-motion: reduce`.
- **Keyboard Reordering:** `.stop-drag-handle` supports `@dnd-kit` `KeyboardSensor` (`Space`/`Enter` pick up, `ArrowUp`/`ArrowDown` move, `Space`/`Enter` drop, `Escape` cancel) with Korean screen-reader announcements.
- **Optimistic Persistence:** Dropping at a new index updates the itinerary order immediately, persists `move_stop` in the background, shows the existing Undo-capable toast on success, and rolls back with an error toast on failure. Dropping at the same index is a no-op. Existing `time` text on stops is never modified on reorder.
- **StopDialog Draft Reordering (`.stop-order-preview`):** In edit mode, `위로`/`아래로` buttons update a local draft target index without closing the modal and render a live neighbor preview (`순서 N / M` with previous/next stop labels) inside the modal. Submitting (`저장`) sends field edits and position change atomically in a single `applyOps` call (single Undo entry); canceling discards both; a no-op submit closes without saving.

## 12. Headless UI Primitives & Icon System (v5)

- **Standard Primitives (`radix-ui`) & Icons (`lucide-react`):** Overlays, menus, and notifications (`Dialog`, `AlertDialog`, `DropdownMenu`, `Toast`) use the unified `radix-ui` package, and `components/Icon.tsx` delegates SVG paths to `lucide-react` (`strokeWidth: 1.75`, standardized `16px`/`14px` sizes) behind the existing `<Icon name="..." />` adapter alongside `.utility-more__menu` and `.chat-history__menu`. All component styling uses existing semantic CSS tokens (`var(--...)`) only — zero Tailwind, CSS frameworks, or raw hex/rgba literals.
- **Portal Layering & Print:** Portaled overlays render into `document.body` (inheriting `data-theme` and `data-color-mode` from `<html>`) with deterministic z-index layers (`[data-radix-popper-content-wrapper]` `70` for `.utility-more__menu` and `.chat-history__menu`, `.modal-overlay` `80`, `.modal-panel` `81`, `.toast-viewport` `90`), and `.modal-overlay`, `.modal-panel`, `.utility-more__menu`, `.chat-history__menu`, and `.toast-viewport` are hidden under `@media print`.
- **Intentionally Unchanged Surfaces:** `ChatPanel` (retains its `<aside>` split pane / mobile drawer shell with custom Pointer Events horizontal resize rather than a split-pane framework), `TripTabs`, `ActivityFeed`, and responsive CSS bottom-sheet modals (no swipe-to-dismiss drawer library) remain unchanged.

## 13. Trip Flags

- Country flags are SVGs (`country-flag-icons`, rendered by `components/TripFlag.tsx`), never flag emoji: Windows has no flag glyphs and shows "JP"/"AU".
- `tripDisplayTitle()` returns text without a flag; `tripFlagCode()` supplies the code. Used in the trip header `h1` and trip tabs; sized in `em` (`.trip-flag`).
- To support a new country, add it to `FLAG_CODES` in `lib/format.ts` and `FLAGS` in `TripFlag.tsx`.

## 14. Day Route Map & Mobile Route Expansion (v6)

All v6 **Day route** styles use existing semantic CSS tokens (`var(--...)`) and `color-mix()` only — zero raw hex or `rgb()`/`rgba()` literals in component stylesheets (`leaflet/dist/leaflet.css` is imported via `app/globals.css`).

- **Interactive Map Engine & Color Mode Sync:** Desktop `MapPanel` (in **Day route** overview), fullscreen `DayRouteModal`, and mobile `.day-route-inline` render an interactive `leaflet` canvas using keyless OpenStreetMap standard tiles (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`, `maxZoom: 19`). In `dark` mode, `@media screen` applies `filter: invert(1) hue-rotate(180deg) brightness(0.9) contrast(0.92) saturate(0.85)` strictly to `[data-color-mode="dark"] .route-map__canvas .leaflet-tile-pane` so markers, hotel anchor, and polyline keep exact semantic tokens while print stays unaffected; a `MutationObserver` on `data-color-mode` and `data-theme` re-renders the `--accent` sequence polyline on changes. Leaflet zoom buttons use `44×44px` touch targets styled with `--surface` / `--ink` / `--line` / `--shadow-subtle` (`--surface-soft` / `--muted` when disabled), and marker tooltips use `--surface` / `--ink` / `--line` / `--shadow-subtle` so dark mode stays legible. `.route-map__canvas` establishes `isolation: isolate; z-index: 0` so Leaflet panes never stack above sticky navigation, Radix poppers (`70`), modals (`80/81`), or toasts (`90`). When `body[data-chat-resizing="true"]` is set, `.route-map__canvas` disables pointer events.
- **Single-Day Route Overview & Stop Single-Place View:** `MapPanel` displays one **Day route** at a time (locked to `activeDay` when selected, or switched via `44×44px`-target `.map-day-pills` / `.map-day-pill` buttons in `전체` mode) with `44px` `전체 맞춤` (`locateFixed`) and `크게 보기` (`maximize`, opening `.modal-panel--map` `960px` dialog) toolbar controls. Selecting a **Stop** switches `MapPanel` to that **Stop**'s single-place Google Maps `output=embed` `iframe` (even if the **Day** has other plotted **Stop** coordinates, so unlocated or distant **Stop** entries like airports render accurately) and replaces the route toolbar controls with a single `44px` `루트 지도` button (`map` icon) to return to the same **Day**'s **Day route** (omitting redundant toolbar external links on the `iframe`). Below-map `.map-actions` (`장소 열기`, `숙소에서 길찾기`, `오늘 경로`) and Day-header `오늘 경로` / travel-mode controls are omitted.
- **Numbered Markers, Hotel Pin & Polyline:** Plotted **Stop** markers render as `28×28px` circular `--ink` / `--on-ink` pins (`tabular-nums` **Manual order** `1, 2, 3...`), shifting to `--accent-fill` / `--on-accent` (with soft `--accent-soft` halo) when active, `--success` / `--on-ink` when visited, and `0.38` opacity when dimmed by category filtering. The trip hotel renders as a distinct `--surface` / `--ink` rounded anchor marker with a `bed` glyph and is excluded from the `--accent` sequence polyline. Co-located stops (`< 15m`) receive deterministic pixel anchor offsets, and a co-located hotel pin within `15m` of any plotted **Stop** shifts by `[-18, -10]` pixels (`iconAnchor` and tooltip offset) to stay visible.
- **Itinerary Matching & Missing-Coord Banner:** `.stop-row` renders a compact `.stop-order-badge` (`22px` height, `min-width: 22px`, `tabular-nums`) matching the **Day route** pins. Stops (and hotel) without `lat`/`lng` are summarized in `.route-map__missing` (`--warning-soft` / `--warning`) with an editor-only `자동 찾기` action button (`44px` min-height); on mobile (`≤720px`), `.route-map__missing` stacks vertically (`flex-direction: column; align-items: flex-start`) so the action button stays clear of `.chat-fab`.
- **Mobile (`≤720px`) Day Route & Stop Inline Map:** Each `.day-card__header` includes a `44px` `.day-route-toggle` (`루트 지도`) that toggles `.day-route-inline` (`240px` interactive map + `전체 맞춤`/`크게 보기`/`닫기`) at the top of the card. Tapping a **Stop** opens `.inline-map` directly beneath that **Stop** with a `220px` single-place Google Maps `iframe` for the tapped **Stop**, `.inline-map__toolbar` (`닫기`), and `.inline-map__details` without below-map action buttons.
- **Print (`@media print`):** `.day-route-toggle`, `.day-route-inline`, `.route-map__controls`, `.route-map__missing`, and `.stop-order-badge` (kept compact or hidden cleanly without map chrome; maps remain `display: none !important`).
