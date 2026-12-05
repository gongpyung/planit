export type ColorMode = "system" | "light" | "dark";
export type ResolvedColorMode = "light" | "dark";

export const COLOR_MODE_STORAGE_KEY = "planit:color-mode";
export const COLOR_MODE_EVENT = "planit:color-mode-change";
export const COLOR_MODE_QUERY = "(prefers-color-scheme: dark)";

const MODE_NAME: Record<ColorMode, string> = {
  system: "시스템",
  light: "라이트",
  dark: "다크",
};

const NEXT_MODE: Record<ColorMode, ColorMode> = {
  system: "light",
  light: "dark",
  dark: "system",
};

export function parseColorMode(raw: string | null | undefined): ColorMode {
  return raw === "light" || raw === "dark" || raw === "system" ? raw : "system";
}

export function nextColorMode(mode: ColorMode): ColorMode {
  return NEXT_MODE[mode];
}

export function resolveColorMode(mode: ColorMode, systemDark: boolean): ResolvedColorMode {
  if (mode === "system") return systemDark ? "dark" : "light";
  return mode;
}

export function readStoredColorMode(storage: Pick<Storage, "getItem"> | null): ColorMode {
  if (!storage) return "system";
  try {
    return parseColorMode(storage.getItem(COLOR_MODE_STORAGE_KEY));
  } catch {
    return "system";
  }
}

export function writeStoredColorMode(
  storage: Pick<Storage, "setItem" | "removeItem"> | null,
  mode: ColorMode,
): void {
  if (!storage) return;
  try {
    if (mode === "system") storage.removeItem(COLOR_MODE_STORAGE_KEY);
    else storage.setItem(COLOR_MODE_STORAGE_KEY, mode);
  } catch {
    // Storage can be blocked (private mode); the mode then lasts for this page only.
  }
}

export function applyColorMode(
  root: { dataset: DOMStringMap },
  mode: ColorMode,
  systemDark: boolean,
): void {
  root.dataset.colorMode = resolveColorMode(mode, systemDark);
}

export function colorModeAriaLabel(mode: ColorMode): string {
  return `테마: ${MODE_NAME[mode]} — 누르면 ${MODE_NAME[nextColorMode(mode)]}`;
}

/** Runs in <head> before first paint. Keep it dependency-free and ES5-safe. */
export function colorModeInitScript(): string {
  const key = JSON.stringify(COLOR_MODE_STORAGE_KEY);
  const query = JSON.stringify(COLOR_MODE_QUERY);
  return `(function(){try{var m=localStorage.getItem(${key});var d=m==="dark"||(m!=="light"&&matchMedia(${query}).matches);document.documentElement.dataset.colorMode=d?"dark":"light"}catch(e){}})()`;
}
