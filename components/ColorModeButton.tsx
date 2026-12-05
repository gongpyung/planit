"use client";

import { colorModeAriaLabel, type ColorMode } from "@/lib/colorMode";
import { useColorMode } from "@/lib/useColorMode";
import { Icon, type IconName } from "./Icon";

const MODE_ICON: Record<ColorMode, IconName> = {
  system: "monitor",
  light: "sun",
  dark: "moon",
};

export function ColorModeButton() {
  const { mode, cycle } = useColorMode();
  const label = colorModeAriaLabel(mode);

  return (
    <button
      type="button"
      className="tool-button color-mode-button"
      aria-label={label}
      title={label}
      onClick={cycle}
    >
      <Icon name={MODE_ICON[mode]} size={16} />
    </button>
  );
}
