import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const STYLES = path.resolve(process.cwd(), "app/styles");
const read = (file: string) => readFileSync(path.join(STYLES, file), "utf8");

const DARK_TOKENS = [
  "--bg",
  "--surface",
  "--surface-soft",
  "--surface-muted",
  "--ink",
  "--muted",
  "--line",
  "--line-strong",
  "--accent-ink",
  "--accent-soft",
  "--info",
  "--route-fg",
  "--success",
  "--success-soft",
  "--warning",
  "--warning-soft",
  "--on-ink",
  "--ink-hover",
  "--ink-disabled",
  "--surface-hover",
  "--surface-focus",
  "--surface-glass",
  "--surface-glass-strong",
  "--line-soft",
  "--line-swatch",
  "--overlay-modal",
  "--overlay-drawer",
  "--shadow-subtle",
  "--shadow-elevated",
  "--shadow-toast",
  "--shadow-whisper",
];

describe("dark palette", () => {
  const base = read("base.css");
  const start = base.indexOf("@media screen");
  const end = base.indexOf("\n* {", start);
  const darkBlock = start === -1 ? "" : base.slice(start, end);

  it("lives inside @media screen so print stays light", () => {
    expect(start).toBeGreaterThan(-1);
    expect(darkBlock).toContain('[data-color-mode="dark"]');
    expect(darkBlock).toContain("color-scheme: dark");
  });

  it("overrides every neutral and semantic token", () => {
    for (const token of DARK_TOKENS) {
      expect(darkBlock, `missing dark ${token}`).toMatch(new RegExp(`${token}:`));
    }
  });

  it("defines every dark-overridden semantic token in the light root too", () => {
    const rootEnd = base.indexOf("[data-theme=\"harbour\"]");
    const lightRoot = base.slice(0, rootEnd);
    for (const token of DARK_TOKENS) {
      expect(lightRoot, `missing light ${token}`).toMatch(new RegExp(`${token}:`));
    }
  });

  it("keeps preset accents and lifts only monochrome", () => {
    expect(darkBlock).not.toMatch(/\[data-color-mode="dark"\]\s*\{[^}]*--accent:/);
    expect(darkBlock).toContain('[data-color-mode="dark"][data-theme="monochrome"]');
    expect(darkBlock).toMatch(
      /\[data-color-mode="dark"\]\[data-theme="monochrome"\]\s*\{[^}]*--on-accent:/,
    );
  });

  it("maps --tag-booked-fg to --accent-ink for dark-mode contrast", () => {
    expect(base).toContain("--tag-booked-fg: var(--accent-ink);");
  });
});

const ALLOWED_LITERALS = new Set(["#03c75a", "#2563eb", "#ffffff"]);
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g;

describe("component stylesheets", () => {
  it("use tokens instead of raw colors (brand dots excepted)", () => {
    const offenders: string[] = [];
    const files = readdirSync(STYLES).filter((f) => f.endsWith(".css") && f !== "base.css");
    for (const file of files) {
      read(file)
        .split("\n")
        .forEach((line, index) => {
          for (const match of line.match(COLOR_LITERAL) ?? []) {
            if (!ALLOWED_LITERALS.has(match.toLowerCase())) {
              offenders.push(`${file}:${index + 1} ${match}`);
            }
          }
        });
    }
    expect(offenders).toEqual([]);
  });

  it("never pairs Ink-filled backgrounds with the accent text color", () => {
    const chat = read("chat.css");
    expect(chat).not.toMatch(/background:\s*var\(--ink\);\s*color:\s*var\(--on-accent\)/);
  });

  it("uses --accent-ink instead of --accent-dark for text in component stylesheets", () => {
    const files = readdirSync(STYLES).filter((f) => f.endsWith(".css") && f !== "base.css");
    const offenders = files.filter((file) =>
      /(?:^|[;\s{])color:\s*var\(--accent-dark\)/.test(read(file)),
    );
    expect(offenders).toEqual([]);
  });

  it("highlights the full active .stop-row without letting .stop-card cover .stop-check", () => {
    const itinerary = read("itinerary.css");
    const visitedIndex = itinerary.indexOf(".stop-row.is-visited");
    const activeRowIndex = itinerary.indexOf(".stop-row:has(> .stop-card.is-active)");
    expect(visitedIndex).toBeGreaterThan(-1);
    expect(activeRowIndex).toBeGreaterThan(visitedIndex);
    expect(itinerary).toMatch(/\.stop-card\.is-active[\s\S]*?background:\s*transparent;/);
  });
});
