import { readFileSync } from "node:fs";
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
  "--accent-soft",
  "--info",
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
  });
});
