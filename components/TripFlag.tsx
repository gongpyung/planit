import type { FlagComponent } from "country-flag-icons/react/3x2";
import AU from "country-flag-icons/react/3x2/AU";
import JP from "country-flag-icons/react/3x2/JP";
import type { TripFlagCode } from "@/lib/format";

// SVG flags: Windows has no flag-emoji glyphs, so emoji would render as "JP"/"AU".
const FLAGS: Record<TripFlagCode, FlagComponent> = { JP, AU };

export function TripFlag({ code }: { code: TripFlagCode | undefined }) {
  if (!code) return null;
  const Flag = FLAGS[code];
  return <Flag className="trip-flag" aria-hidden="true" focusable="false" />;
}
