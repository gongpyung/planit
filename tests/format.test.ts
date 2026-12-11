import { describe, expect, it } from "vitest";
import {
  addDays,
  dateRange,
  daysInRange,
  defaultTabForTrip,
  isIsoDate,
  isPastTrip,
  parseLocationHash,
  safeHeroUrl,
  safeHttpUrl,
  todayKstIso,
  tripCountdownBadge,
  tripDisplayTitle,
  tripFlagCode,
  tripEndDateIso,
  tripEyebrowDates,
  tripStartDateIso,
} from "@/lib/format";
import { googleRouteUrl, googleSearchUrl } from "@/lib/maps";

describe("format utilities", () => {
  it("validates HTTP links and applies stricter options for CSS URLs", () => {
    expect(safeHttpUrl(" https://example.com/place?a=1 ")).toBe("https://example.com/place?a=1");
    expect(safeHttpUrl("http://example.com")).toBe("http://example.com/");
    expect(safeHttpUrl("javascript:alert(1)")).toBe("");
    expect(safeHttpUrl("ftp://example.com/file")).toBe("");
    expect(safeHttpUrl(null)).toBe("");
    expect(safeHttpUrl("")).toBe("");
    expect(safeHttpUrl("   ")).toBe("");
    expect(safeHttpUrl('https://example.com/a")', { rejectCssChars: true })).toBe("");
    expect(safeHttpUrl("https://example.com/abcd", { maxLength: 22 })).toBe("https://example.com/ab");
  });

  it("rejects impossible calendar dates that JS Date rolls over", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-31")).toBe(false);
    expect(isIsoDate("2026-04-31")).toBe(false);
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2025-02-29")).toBe(false);
    expect(isIsoDate("not-a-date")).toBe(false);
  });

  it("computes inclusive date ranges across month boundaries", () => {
    expect(addDays("2026-04-30", 1)).toBe("2026-05-01");
    expect(daysInRange("2026-04-30", "2026-05-02")).toEqual([
      "2026-04-30",
      "2026-05-01",
      "2026-05-02",
    ]);
    expect(dateRange("2026-12-17", "2026-12-20")).toBe("2026년 12월 17일 - 12월 20일");
    expect(dateRange("2026-04-30", "2026-05-05")).toBe("2026년 4월 30일 - 5월 5일");
    expect(dateRange("2026-12-30", "2027-01-03")).toBe("2026년 12월 30일 - 2027년 1월 3일");
  });

  it("normalizes legacy seed titles and eyebrow dates for display", () => {
    expect(tripDisplayTitle({ id: "trip-sapporo", title: "삿포로 겨울 여행 ❄️" })).toBe(
      "삿포로",
    );
    expect(
      tripDisplayTitle({ id: "trip-sapporo", title: "🇯🇵 삿포로 26.12.17 - 26.12.20" }),
    ).toBe("삿포로");
    expect(tripDisplayTitle({ id: "trip-sydney", title: "콩부부 시드니 여행" })).toBe(
      "시드니",
    );
    expect(tripDisplayTitle({ id: "trip-sydney", title: "시드니 가족 여행" })).toBe(
      "시드니 가족 여행",
    );
    expect(tripDisplayTitle({ id: "x", title: "🇯🇵 도쿄" })).toBe("도쿄");
    expect(tripDisplayTitle({ id: "x", title: "🇫🇷 파리" })).toBe("🇫🇷 파리");
    expect(tripFlagCode({ id: "trip-sapporo", title: "삿포로" })).toBe("JP");
    expect(tripFlagCode({ id: "trip-sydney", title: "시드니 가족 여행" })).toBe("AU");
    expect(tripFlagCode({ id: "x", title: "🇯🇵 도쿄" })).toBe("JP");
    expect(tripFlagCode({ id: "x", title: "도쿄" })).toBeUndefined();

    expect(
      tripEyebrowDates({
        eyebrow: "4월 30일 - 5월 5일",
        startDate: "2026-04-30",
        endDate: "2026-05-05",
      }),
    ).toBe("2026년 4월 30일 - 5월 5일");
    expect(
      tripEyebrowDates({
        eyebrow: "12월 17일 - 12월 20일",
        startDate: "2026-12-17",
        endDate: "2026-12-20",
      }),
    ).toBe("2026년 12월 17일 - 12월 20일");
    expect(
      tripEyebrowDates({
        eyebrow: "2026년 12월 17일 - 12월 20일",
        startDate: "2026-12-17",
        endDate: "2026-12-20",
      }),
    ).toBe("2026년 12월 17일 - 12월 20일");
    expect(
      tripEyebrowDates({
        eyebrow: "Winter",
        startDate: "2026-12-17",
        endDate: "2026-12-20",
      }),
    ).toBe("Winter");
    expect(
      tripEyebrowDates({
        eyebrow: "",
        startDate: "2026-12-17",
        endDate: "2026-12-20",
      }),
    ).toBe("2026년 12월 17일 - 12월 20일");
  });

  it("identifies past trips using KST dates", () => {
    expect(todayKstIso(new Date("2026-12-01T14:59:00Z"))).toBe("2026-12-01");
    expect(todayKstIso(new Date("2026-12-01T15:30:00Z"))).toBe("2026-12-02");

    expect(tripEndDateIso({ endDate: "2026-05-05", startDate: "2026-04-30" })).toBe("2026-05-05");
    expect(
      tripEndDateIso({
        days: [{ date: "2026-05-01" }, { date: "2026-05-04" }, { date: "2026-05-02" }],
      }),
    ).toBe("2026-05-04");

    expect(isPastTrip({ endDate: "2026-05-05" }, "2026-12-01")).toBe(true);
    expect(isPastTrip({ endDate: "2026-12-01" }, "2026-12-01")).toBe(false);
    expect(isPastTrip({ endDate: "2026-12-20" }, "2026-12-01")).toBe(false);
    expect(isPastTrip({}, "2026-12-01")).toBe(false);
  });

  it("accepts only http/https heroImage URLs without CSS injection characters", () => {
    expect(safeHeroUrl("https://images.unsplash.com/photo-1?w=800")).toBe(
      "https://images.unsplash.com/photo-1?w=800",
    );
    expect(safeHeroUrl("javascript:alert(1)")).toBe("");
    expect(safeHeroUrl("data:image/svg+xml,<svg></svg>")).toBe("");
    expect(safeHeroUrl('https://example.com/a.jpg")}')).toBe("");
    expect(safeHeroUrl("https://example.com/a\nb.jpg")).toBe("");
  });

  it("builds Google Maps search and multi-stop route URLs", () => {
    expect(googleSearchUrl("Otaru Canal")).toContain("query=Otaru+Canal");
    const route = googleRouteUrl(
      [{ query: "Sapporo Station" }, { query: "Odori Park" }, { query: "Susukino" }],
      "transit",
    );
    expect(route).toContain("origin=Sapporo+Station");
    expect(route).toContain("destination=Susukino");
    expect(route).toContain("waypoints=Odori+Park");
    expect(route).toContain("travelmode=transit");
  });

  it("computes KST countdown badges for upcoming, start-day, ongoing, and past trips", () => {
    const sapporo = { startDate: "2026-12-17", endDate: "2026-12-20" };
    expect(tripStartDateIso(sapporo)).toBe("2026-12-17");
    expect(tripStartDateIso({ days: [{ date: "2026-12-19" }, { date: "2026-12-17" }] })).toBe(
      "2026-12-17",
    );

    expect(tripCountdownBadge(sapporo, "2026-12-06")).toEqual({
      label: "D-11",
      tone: "upcoming",
    });
    expect(tripCountdownBadge(sapporo, "2026-12-17")).toEqual({
      label: "D-Day",
      tone: "today",
    });
    expect(tripCountdownBadge(sapporo, "2026-12-18")).toEqual({
      label: "여행 2일차",
      tone: "ongoing",
    });
    expect(tripCountdownBadge(sapporo, "2026-12-20")).toEqual({
      label: "여행 4일차",
      tone: "ongoing",
    });
    expect(tripCountdownBadge(sapporo, "2026-12-21")).toBeNull();
    expect(tripCountdownBadge({}, "2026-12-06")).toBeNull();
  });

  it("picks itinerary as default tab only for past trips with no summary/tips/checklist", () => {
    const emptyPast = { startDate: "2026-04-30", endDate: "2026-05-05" };
    expect(defaultTabForTrip(emptyPast, "2026-12-06")).toBe("itinerary");

    const filledPast = {
      ...emptyPast,
      tips: [{ id: "t1", category: "결제", title: "팁", bullets: ["내용"] }],
    };
    expect(defaultTabForTrip(filledPast, "2026-12-06")).toBe("summary");

    const emptyFuture = { startDate: "2026-12-17", endDate: "2026-12-20" };
    expect(defaultTabForTrip(emptyFuture, "2026-12-06")).toBe("summary");
  });

  it("parses both tab hashes and itinerary day/stop deep links", () => {
    expect(parseLocationHash("#/trip-sapporo/tab/tips")).toEqual({
      tripId: "trip-sapporo",
      tab: "tips",
    });
    expect(parseLocationHash("#/trip-sapporo/tab/unknown")).toEqual({
      tripId: "trip-sapporo",
    });
    expect(parseLocationHash("#/trip-sapporo/sp-d2/sp-d2-s5")).toEqual({
      tripId: "trip-sapporo",
      dayId: "sp-d2",
      stopId: "sp-d2-s5",
    });
  });
});
