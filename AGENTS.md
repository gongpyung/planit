# Agent Instructions

Before touching UI, DOM structure, CSS, visual copy, manifest colors, responsive behavior, or print styling, read `DESIGN.md` first.

For Airbnb-inspired UI work:

- Treat `DESIGN.md` as the design contract and update it before introducing new tokens, components, states, breakpoints, or motion.
- Stack is Next.js 15 App Router + TypeScript + Supabase Postgres + `@google/genai`. Prefer well-established, widely adopted libraries for complex UI or interaction patterns instead of hand-rolling them, keeping visuals aligned with `DESIGN.md` tokens.
- Do not use Airbnb logos, wordmarks, proprietary font files, trademarked assets, or brand copy.
- Keep `airbnb` as the default theme and preserve backward compatibility for the 6 legacy theme presets.
- Preserve itinerary filters, category chips, map links/day-route maps (and no-coordinate iframe fallback), visited state, deep links, mobile inline maps, and print output.
- Run `npm test`, `npm run typecheck`, `npm run build`, and responsive browser QA at mobile (`390px`), tablet (`820px`), and desktop (`1440px`) widths for any meaningful change.

## Domain Docs

Before exploring code, designing, writing plans, or naming domain concepts, read `docs/agents/domain.md` (single-context layout: root `GLOSSARY.md` and `docs/adr/`). If `GLOSSARY.md` or `docs/adr/` does not exist yet, proceed silently.

## Skill Boundaries

- **Default dev lifecycle** (brainstorming, planning, worktrees, TDD, debugging, review, verification, branch finish): use `superpowers` skills.
- **Domain terminology & ADRs** (new domain concepts, major/ambiguous features): use `grill-with-docs` / `domain-modeling` to update `GLOSSARY.md` and `docs/adr/`, then hand off to `superpowers` (`writing-plans` -> execution).
- **Architecture reviews & session retros**: use `improve-codebase-architecture` (with `codebase-design`) and `retro`.
- **Session handoff & re-explanation**: use `handoff` when switching sessions/agents; use `wait-what` when re-pitching unclear explanations using `GLOSSARY.md` vocabulary.
- **Docs vs. skills**: use `writing-for-agents` when editing `AGENTS.md`/`CLAUDE.md` or pointer docs; use `writing-skills` when authoring or testing agent skills.
