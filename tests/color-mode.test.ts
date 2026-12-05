import { describe, expect, it } from "vitest";
import {
  COLOR_MODE_STORAGE_KEY,
  applyColorMode,
  colorModeAriaLabel,
  colorModeInitScript,
  nextColorMode,
  parseColorMode,
  readStoredColorMode,
  resolveColorMode,
  writeStoredColorMode,
} from "@/lib/colorMode";

function memoryStorage(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
    removeItem: (key: string) => {
      delete data[key];
    },
  };
}

const throwingStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("parseColorMode", () => {
  it("accepts the three modes", () => {
    expect(parseColorMode("system")).toBe("system");
    expect(parseColorMode("light")).toBe("light");
    expect(parseColorMode("dark")).toBe("dark");
  });

  it("falls back to system for anything else", () => {
    expect(parseColorMode(null)).toBe("system");
    expect(parseColorMode(undefined)).toBe("system");
    expect(parseColorMode("")).toBe("system");
    expect(parseColorMode("sepia")).toBe("system");
  });
});

describe("nextColorMode", () => {
  it("cycles system -> light -> dark -> system", () => {
    expect(nextColorMode("system")).toBe("light");
    expect(nextColorMode("light")).toBe("dark");
    expect(nextColorMode("dark")).toBe("system");
  });
});

describe("resolveColorMode", () => {
  it("follows the OS only in system mode", () => {
    expect(resolveColorMode("system", true)).toBe("dark");
    expect(resolveColorMode("system", false)).toBe("light");
    expect(resolveColorMode("light", true)).toBe("light");
    expect(resolveColorMode("dark", false)).toBe("dark");
  });
});

describe("stored color mode", () => {
  it("reads a pinned mode and defaults to system", () => {
    expect(readStoredColorMode(memoryStorage({ [COLOR_MODE_STORAGE_KEY]: "dark" }))).toBe("dark");
    expect(readStoredColorMode(memoryStorage())).toBe("system");
    expect(readStoredColorMode(null)).toBe("system");
    expect(readStoredColorMode(throwingStorage)).toBe("system");
  });

  it("stores light/dark and clears the pin for system", () => {
    const storage = memoryStorage();
    writeStoredColorMode(storage, "dark");
    expect(storage.data[COLOR_MODE_STORAGE_KEY]).toBe("dark");
    writeStoredColorMode(storage, "system");
    expect(COLOR_MODE_STORAGE_KEY in storage.data).toBe(false);
  });

  it("never throws when storage is unavailable", () => {
    expect(() => writeStoredColorMode(null, "dark")).not.toThrow();
    expect(() => writeStoredColorMode(throwingStorage, "dark")).not.toThrow();
  });
});

describe("applyColorMode", () => {
  it("writes the resolved mode to data-color-mode", () => {
    const root = { dataset: {} as DOMStringMap };
    applyColorMode(root, "system", true);
    expect(root.dataset.colorMode).toBe("dark");
    applyColorMode(root, "light", true);
    expect(root.dataset.colorMode).toBe("light");
  });
});

describe("colorModeAriaLabel", () => {
  it("names the current mode and the next action", () => {
    expect(colorModeAriaLabel("system")).toBe("테마: 시스템 — 누르면 라이트");
    expect(colorModeAriaLabel("light")).toBe("테마: 라이트 — 누르면 다크");
    expect(colorModeAriaLabel("dark")).toBe("테마: 다크 — 누르면 시스템");
  });
});

describe("colorModeInitScript", () => {
  function run(stored: string | null, systemDark: boolean) {
    const doc = { documentElement: { dataset: {} as Record<string, string> } };
    new Function("localStorage", "matchMedia", "document", colorModeInitScript())(
      { getItem: () => stored },
      () => ({ matches: systemDark }),
      doc,
    );
    return doc.documentElement.dataset.colorMode;
  }

  it("follows the OS when nothing is pinned", () => {
    expect(run(null, true)).toBe("dark");
    expect(run(null, false)).toBe("light");
  });

  it("lets a pinned mode win over the OS", () => {
    expect(run("light", true)).toBe("light");
    expect(run("dark", false)).toBe("dark");
  });

  it("treats garbage as system", () => {
    expect(run("sepia", true)).toBe("dark");
  });

  it("leaves the attribute unset when storage throws", () => {
    const doc = { documentElement: { dataset: {} as Record<string, string> } };
    new Function("localStorage", "matchMedia", "document", colorModeInitScript())(
      {
        getItem: () => {
          throw new Error("blocked");
        },
      },
      () => ({ matches: true }),
      doc,
    );
    expect(doc.documentElement.dataset.colorMode).toBeUndefined();
  });
});
