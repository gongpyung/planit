import { TRIP_TABS, type TripTab } from "./types";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function toDate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, (month ?? 1) - 1, day ?? 1);
}

export function toIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const date = toDate(value);
  return !Number.isNaN(date.getTime()) && toIso(date) === value;
}

export function monthDay(iso: string): string {
  if (!isIsoDate(iso)) return iso;
  const date = toDate(iso);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

export function weekday(iso: string): string {
  if (!isIsoDate(iso)) return "";
  return WEEKDAYS[toDate(iso).getDay()];
}

export function dateRange(start: string, end: string): string {
  if (!isIsoDate(start) || !isIsoDate(end)) return "";
  const a = toDate(start);
  const b = toDate(end);
  const sameYear = a.getFullYear() === b.getFullYear();
  if (sameYear) {
    return `${a.getFullYear()}년 ${a.getMonth() + 1}월 ${a.getDate()}일 - ${b.getMonth() + 1}월 ${b.getDate()}일`;
  }
  return `${a.getFullYear()}년 ${a.getMonth() + 1}월 ${a.getDate()}일 - ${b.getFullYear()}년 ${b.getMonth() + 1}월 ${b.getDate()}일`;
}

export type TripFlagCode = "JP" | "AU";

const FLAG_CODES: readonly string[] = ["JP", "AU"];
const LEADING_FLAG = /^([\u{1F1E6}-\u{1F1FF}]{2})\s*/u;

function leadingFlagCode(title: string): { code: TripFlagCode; rest: string } | null {
  const match = LEADING_FLAG.exec(title);
  if (!match) return null;
  const code = [...match[1]].map((c) => String.fromCharCode(c.codePointAt(0)! - 0x1f1e6 + 65)).join("");
  return FLAG_CODES.includes(code) ? { code: code as TripFlagCode, rest: title.slice(match[0].length) } : null;
}

// Windows has no flag-emoji glyphs (they render as "JP"/"AU"), so flags are drawn as SVGs
// (see TripFlag) and display titles never contain the flag emoji.
export function tripFlagCode(trip: { id: string; title: string }): TripFlagCode | undefined {
  if (trip.id === "trip-sapporo") return "JP";
  if (trip.id === "trip-sydney") return "AU";
  return leadingFlagCode(trip.title)?.code;
}

export function tripDisplayTitle(trip: { id: string; title: string }): string {
  if (
    trip.id === "trip-sapporo" &&
    (trip.title === "삿포로 겨울 여행 ❄️" || leadingFlagCode(trip.title)?.rest === "삿포로 26.12.17 - 26.12.20")
  ) {
    return "삿포로";
  }
  if (trip.id === "trip-sydney" && trip.title === "콩부부 시드니 여행") {
    return "시드니";
  }
  return leadingFlagCode(trip.title)?.rest ?? trip.title;
}

export function tripEyebrowDates(trip: {
  eyebrow?: string;
  startDate?: string;
  endDate?: string;
}): string {
  const fallback = trip.startDate && trip.endDate ? dateRange(trip.startDate, trip.endDate) : "";
  const raw = trip.eyebrow || fallback;
  if (!raw) return "";
  if (!/\d{4}년/.test(raw) && /^\d{1,2}월\s*\d{1,2}일/.test(raw) && isIsoDate(trip.startDate)) {
    return `${trip.startDate.slice(0, 4)}년 ${raw}`;
  }
  return raw;
}

export function addDays(iso: string, days: number): string {
  const date = toDate(iso);
  date.setDate(date.getDate() + days);
  return toIso(date);
}

const kstDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayKstIso(now: Date = new Date()): string {
  const parts = kstDateFormatter.formatToParts(now);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

export function tripEndDateIso(trip: {
  endDate?: string;
  startDate?: string;
  days?: Array<{ date?: string }>;
}): string {
  if (isIsoDate(trip.endDate)) return trip.endDate;
  let maxDay = "";
  for (const day of trip.days ?? []) {
    if (isIsoDate(day.date) && day.date > maxDay) {
      maxDay = day.date;
    }
  }
  if (maxDay) return maxDay;
  if (isIsoDate(trip.startDate)) return trip.startDate;
  return "";
}

export function isPastTrip(
  trip: {
    endDate?: string;
    startDate?: string;
    days?: Array<{ date?: string }>;
  },
  todayIso: string = todayKstIso(),
): boolean {
  const end = tripEndDateIso(trip);
  return Boolean(end && isIsoDate(todayIso) && end < todayIso);
}

function isoDayDiff(fromIso: string, toIsoValue: string): number {
  const [y1, m1, d1] = fromIso.split("-").map(Number);
  const [y2, m2, d2] = toIsoValue.split("-").map(Number);
  const utc1 = Date.UTC(y1, (m1 ?? 1) - 1, d1 ?? 1);
  const utc2 = Date.UTC(y2, (m2 ?? 1) - 1, d2 ?? 1);
  return Math.round((utc2 - utc1) / 86_400_000);
}

/** Resolve the earliest valid ISO start date for a trip from startDate, days, or endDate. */
export function tripStartDateIso(trip: {
  startDate?: string;
  endDate?: string;
  days?: Array<{ date?: string }>;
}): string {
  if (isIsoDate(trip.startDate)) return trip.startDate;
  let minDay = "";
  for (const day of trip.days ?? []) {
    if (isIsoDate(day.date) && (!minDay || day.date < minDay)) {
      minDay = day.date;
    }
  }
  if (minDay) return minDay;
  if (isIsoDate(trip.endDate)) return trip.endDate;
  return "";
}

export type CountdownBadge = {
  label: string;
  tone: "upcoming" | "today" | "ongoing";
};

/** Compute the KST D-day or ongoing trip day badge, or null for past/undated trips. */
export function tripCountdownBadge(
  trip: {
    startDate?: string;
    endDate?: string;
    days?: Array<{ date?: string }>;
  },
  todayIso: string = todayKstIso(),
): CountdownBadge | null {
  if (!isIsoDate(todayIso)) return null;
  const start = tripStartDateIso(trip);
  const end = tripEndDateIso(trip);
  if (!start || !end) return null;
  if (todayIso < start) {
    return { label: `D-${isoDayDiff(todayIso, start)}`, tone: "upcoming" };
  }
  if (todayIso === start) {
    return { label: "D-Day", tone: "today" };
  }
  if (todayIso <= end) {
    return { label: `여행 ${isoDayDiff(start, todayIso) + 1}일차`, tone: "ongoing" };
  }
  return null;
}

/** Choose the initial tab for a trip: itinerary for empty past trips, summary otherwise. */
export function defaultTabForTrip(
  trip: {
    startDate?: string;
    endDate?: string;
    days?: Array<{ date?: string }>;
    flights?: unknown[];
    transports?: unknown[];
    tips?: unknown[];
    checklist?: unknown[];
  },
  todayIso: string = todayKstIso(),
): TripTab {
  const hasSupplemental =
    Boolean(trip.flights?.length) ||
    Boolean(trip.transports?.length) ||
    Boolean(trip.tips?.length) ||
    Boolean(trip.checklist?.length);
  if (isPastTrip(trip, todayIso) && !hasSupplemental) {
    return "itinerary";
  }
  return "summary";
}

export function daysInRange(start: string, end: string): string[] {
  if (!isIsoDate(start) || !isIsoDate(end) || end < start) return [];
  const out: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 120) {
    out.push(cursor);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return "방금";
  if (minutes < 60) return `${minutes}분 전`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}시간 전`;
  return `${Math.round(hours / 24)}일 전`;
}

export function safeHttpUrl(
  value: unknown,
  options?: { maxLength?: number; rejectCssChars?: boolean },
): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().slice(0, options?.maxLength);
  if (!trimmed) return "";
  if (options?.rejectCssChars && /["'()\\\r\n]/.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

export function safeHeroUrl(value: unknown): string {
  return safeHttpUrl(value, { maxLength: 600, rejectCssChars: true });
}

export function parseLocationHash(rawHash: string): {
  tripId?: string;
  tab?: TripTab;
  dayId?: string;
  stopId?: string;
} {
  try {
    const cleaned = rawHash.replace(/^#\/?/, "");
    if (!cleaned) return {};
    const parts = cleaned.split("/").map((segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    });
    const [tripId, second, third] = parts;
    if (second === "tab") {
      const tab = TRIP_TABS.find((candidate) => candidate === third);
      return tab ? { tripId: tripId || undefined, tab } : { tripId: tripId || undefined };
    }
    return {
      tripId: tripId || undefined,
      dayId: second || undefined,
      stopId: third || undefined,
    };
  } catch {
    return {};
  }
}
