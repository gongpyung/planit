"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
  COLOR_MODE_EVENT,
  COLOR_MODE_QUERY,
  COLOR_MODE_STORAGE_KEY,
  applyColorMode,
  nextColorMode,
  readStoredColorMode,
  writeStoredColorMode,
  type ColorMode,
} from "./colorMode";

function subscribe(onChange: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COLOR_MODE_STORAGE_KEY) onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(COLOR_MODE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(COLOR_MODE_EVENT, onChange);
  };
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getSnapshot(): ColorMode {
  return readStoredColorMode(safeStorage());
}

function getServerSnapshot(): ColorMode {
  return "system";
}

export function useColorMode(): { mode: ColorMode; cycle: () => void } {
  const mode = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    const query = window.matchMedia(COLOR_MODE_QUERY);
    const apply = () => applyColorMode(document.documentElement, mode, query.matches);
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, [mode]);

  const cycle = useCallback(() => {
    writeStoredColorMode(safeStorage(), nextColorMode(getSnapshot()));
    window.dispatchEvent(new Event(COLOR_MODE_EVENT));
  }, []);

  return { mode, cycle };
}
