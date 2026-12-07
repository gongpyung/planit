import { describe, expect, it } from "vitest";
import { applyOps, coerceTrip, normalizeOps } from "@/lib/ops";
import type { Trip } from "@/lib/types";

const baseTrip: Trip = {
  id: "trip-1",
  title: "삿포로",
  destination: "삿포로",
  eyebrow: "12월 17일 - 18일",
  startDate: "2026-12-17",
  endDate: "2026-12-18",
  heroImage: "",
  theme: "airbnb",
  visited: [],
  version: 1,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  hotel: { name: "Granbell", displayName: "그랑벨", query: "Granbell Sapporo" },
  days: [
    {
      id: "d1",
      date: "2026-12-17",
      title: "1일차",
      summary: "도착",
      travelMode: "transit",
      stops: [
        {
          id: "s1",
          time: "15:00",
          name: "호텔",
          category: "숙소",
          query: "Granbell",
          note: "체크인",
          tags: ["예약"],
        },
      ],
    },
    {
      id: "d2",
      date: "2026-12-18",
      title: "2일차",
      summary: "",
      travelMode: "walking",
      stops: [],
    },
  ],
};

describe("ops engine", () => {
  it("increments sequential dates when multiple add_day ops omit date and mints fresh IDs", () => {
    const { ops, dropped } = normalizeOps(
      [
        { op: "add_day", day: { id: "d1", title: "3일차" } },
        { op: "add_day", day: { id: "d2", title: "4일차" } },
      ],
      baseTrip,
    );
    expect(dropped).toEqual([]);
    expect(ops).toHaveLength(2);
    if (ops[0].op === "add_day" && ops[1].op === "add_day") {
      expect(ops[0].day.date).toBe("2026-12-19");
      expect(ops[1].day.date).toBe("2026-12-20");
      expect(ops[0].day.id).not.toBe("d1");
      expect(ops[1].day.id).not.toBe("d2");
    }
  });

  it("allows clearing optional text fields such as note and time with empty strings", () => {
    const { ops } = normalizeOps(
      [{ op: "update_stop", dayId: "d1", stopId: "s1", stop: { note: "", time: "" } }],
      baseTrip,
    );
    expect(ops).toHaveLength(1);
    const res = applyOps(baseTrip, ops);
    expect(res.trip.days[0].stops[0].note).toBe("");
    expect(res.trip.days[0].stops[0].time).toBe("");
  });

  describe("Stop placement", () => {
    function withStopTimes(times: string[]): Trip {
      const [day, ...otherDays] = baseTrip.days;
      const stops = times.map((time, index) => ({
        ...day.stops[0],
        id: `s${index + 1}`,
        time,
      }));
      return { ...baseTrip, days: [{ ...day, stops }, ...otherDays] };
    }

    function addTimes(existing: string[], time: string, index?: number): string[] {
      const trip = withStopTimes(existing);
      const { ops, dropped } = normalizeOps(
        [{ op: "add_stop", dayId: "d1", stop: { name: "새 장소", time }, index }],
        trip,
      );
      expect(dropped).toEqual([]);
      return applyOps(trip, ops).trip.days[0].stops.map((stop) => stop.time);
    }

    it("uses the start of a time range and keeps equal times in sequence", () => {
      expect(addTimes(["09:00", "선택", "11:30-13:00"], "9:30"))
        .toEqual(["09:00", "선택", "9:30", "11:30-13:00"]);
      expect(addTimes(["11:30-13:00", "12:00"], "오전 11시 30분"))
        .toEqual(["11:30-13:00", "오전 11시 30분", "12:00"]);
      expect(addTimes(["  10:00  "], "09:30-10:30"))
        .toEqual(["09:30-10:30", "  10:00  "]);
    });

    it("places Korean midnight and noon by their clock times", () => {
      expect(addTimes(["00:15", "12:30", "21:00-22:00"], "오전 12시"))
        .toEqual(["오전 12시", "00:15", "12:30", "21:00-22:00"]);
      expect(addTimes(["00:15", "12:30", "21:00-22:00"], "오후 12시"))
        .toEqual(["00:15", "오후 12시", "12:30", "21:00-22:00"]);
    });

    it("inserts before the first strictly later Stop in Manual order", () => {
      expect(addTimes(["18:00", "09:00", "밤"], "15:00"))
        .toEqual(["15:00", "18:00", "09:00", "밤"]);
      expect(addTimes(["18:00", "15:00"], "오후 3시"))
        .toEqual(["오후 3시", "18:00", "15:00"]);
    });

    it("appends when there is no later Stop", () => {
      expect(addTimes(["09:00", "자유"], "22:00")).toEqual(["09:00", "자유", "22:00"]);
      expect(addTimes([], "일몰 전")).toEqual(["일몰 전"]);
    });

    it("clamps an explicit index and uses it for placement", () => {
      expect(addTimes(["09:00"], "22:00", -5)).toEqual(["22:00", "09:00"]);
      expect(addTimes(["09:00"], "08:00", 99)).toEqual(["09:00", "08:00"]);
    });

    it.each(["", "밤", "오후", "자유", "일몰 전", "24:00", "09:60", "오후 0시", "오전 9시 60분", "09:00 예약"])(
      "ignores unparseable time %j for placement",
      (time) => {
        expect(addTimes(["10:00"], time)).toEqual(["10:00", time]);
        expect(addTimes([time, "10:00"], "08:00")).toEqual([time, "08:00", "10:00"]);
      },
    );

    it("preserves Manual order on time edits and preserves time labels on moves", () => {
      const trip = withStopTimes(["09:00", "18:00"]);
      const { ops: editOps } = normalizeOps(
        [{ op: "update_stop", dayId: "d1", stopId: "s1", patch: { time: "23:00" } }],
        trip,
      );
      const edited = applyOps(trip, editOps).trip;
      expect(edited.days[0].stops.map((stop) => stop.id)).toEqual(["s1", "s2"]);

      const { ops: moveOps } = normalizeOps(
        [{ op: "move_stop", dayId: "d1", stopId: "s1", toIndex: 1 }],
        edited,
      );
      const movedStops = applyOps(edited, moveOps).trip.days[0].stops;
      expect(movedStops.map((stop) => stop.id)).toEqual(["s2", "s1"]);
      expect(movedStops.map((stop) => stop.time)).toEqual(["18:00", "23:00"]);
    });
  });

  it("enforces stopsPerDay cumulatively across multiple add_stop ops", () => {
    const raw = Array.from({ length: 26 }, (_, i) => ({
      op: "add_stop",
      dayId: "d2",
      stop: { name: `Place ${i}`, id: "s1" },
    }));
    const { ops, dropped } = normalizeOps(raw, baseTrip);
    expect(ops).toHaveLength(24);
    expect(dropped.length).toBe(2);
    const ids = new Set(ops.map((o) => (o.op === "add_stop" ? o.stop.id : "")));
    expect(ids.has("s1")).toBe(false);
    expect(ids.size).toBe(24);
  });

  it("refuses deleting the last remaining day and rejects unsafe heroImage", () => {
    const { ops, dropped } = normalizeOps(
      [
        { op: "delete_day", dayId: "d1" },
        { op: "delete_day", dayId: "d2" },
        { op: "set_trip", trip: { heroImage: "javascript:alert(1)" } },
      ],
      baseTrip,
    );
    expect(ops).toHaveLength(1);
    expect(dropped).toHaveLength(2);
  });

  it("coerces valid trips and rejects trips with empty days", () => {
    expect(coerceTrip({ title: "빈 여행", days: [] })).toBeNull();
    const valid = coerceTrip({
      title: "테스트",
      theme: "unknown",
      heroImage: "javascript:x",
      aiConstraints: ["  Nut allergy: avoid peanuts  ", "", "   ", "x".repeat(700)],
      days: [{ date: "2026-12-17", stops: [{ name: "스팟" }] }],
    });
    expect(valid?.theme).toBe("airbnb");
    expect(valid?.heroImage).toBe("");
    expect(valid?.aiConstraints).toEqual(["Nut allergy: avoid peanuts", "x".repeat(600)]);
  });

  it("normalizes and applies flight, transport, tip, and checklist ops and preserves empty arrays after delete", () => {
    const { ops, dropped } = normalizeOps(
      [
        {
          op: "add_flight",
          flight: {
            label: "가는 편",
            airline: "대한항공",
            flightNumber: "KE 765",
            date: "2026-12-17",
            from: "인천 (ICN)",
            to: "신치토세 (CTS)",
            departTime: "10:05",
            arriveTime: "12:50",
            duration: "2시간 45분",
          },
        },
        {
          op: "add_transport",
          transport: {
            title: "신치토세 → 삿포로역",
            subtitle: "JR 쾌속 에어포트",
            tags: ["약 37분", "1,230엔"],
            details: ["자유석 Suica 태그 가능"],
            linkUrl: "javascript:alert(1)",
          },
        },
        {
          op: "add_tip",
          tip: {
            category: "ATM",
            title: "세븐은행 ATM",
            badge: "0원 추천",
            tone: "positive",
            bullets: ["신치토세 국제선 2층 도착로비"],
          },
        },
        {
          op: "add_checklist_item",
          item: {
            category: "임산부 · 건강",
            text: "산모수첩",
            essential: true,
          },
        },
      ],
      baseTrip,
    );
    expect(dropped).toEqual([]);
    expect(ops).toHaveLength(4);

    const added = applyOps(baseTrip, ops).trip;
    expect(added.flights).toHaveLength(1);
    expect(added.transports?.[0].linkUrl).toBeUndefined();
    expect(added.tips?.[0].tone).toBe("positive");
    expect(added.checklist?.[0].essential).toBe(true);

    const flightId = added.flights![0].id;
    const tipId = added.tips![0].id;
    const itemId = added.checklist![0].id;

    const { ops: editOps, dropped: editDropped } = normalizeOps(
      [
        { op: "update_flight", flightId, patch: { terminal: "제2터미널" } },
        { op: "update_tip", tipId, patch: { badge: "수수료 0원", tone: "accent" } },
        { op: "update_checklist_item", itemId, patch: { note: "영문 임신확인서 동봉" } },
        { op: "delete_flight", flightId },
      ],
      added,
    );
    expect(editDropped).toEqual([]);
    const edited = applyOps(added, editOps).trip;
    expect(edited.flights).toEqual([]);
    expect(edited.tips?.[0].badge).toBe("수수료 0원");
    expect(edited.checklist?.[0].note).toBe("영문 임신확인서 동봉");
  });

  it("coerces optional flights, transports, tips, and checklist while keeping omitted fields undefined", () => {
    const minimal = coerceTrip({
      title: "기존 여행",
      days: [{ date: "2026-12-17", stops: [{ name: "스팟" }] }],
    });
    expect(minimal?.flights).toBeUndefined();
    expect(minimal?.tips).toBeUndefined();
    expect(minimal?.checklist).toBeUndefined();

    const rich = coerceTrip({
      title: "확장 여행",
      days: [{ date: "2026-12-17", stops: [{ name: "스팟" }] }],
      flights: [
        {
          id: "fl-1",
          label: "가는 편",
          airline: "대한항공",
          flightNumber: "KE 765",
          date: "2026-12-17",
          from: "ICN",
          to: "CTS",
          departTime: "10:05",
          arriveTime: "12:50",
        },
      ],
      transports: [{ id: "tr-1", title: "JR", details: ["37분"], linkUrl: "https://example.com" }],
      tips: [{ id: "tp-1", category: "결제", title: "JPY 선택", bullets: ["엔화 선택"], tone: "bad" }],
      checklist: [{ id: "ck-1", category: "서류", text: "여권", essential: true }],
    });
    expect(rich?.flights).toHaveLength(1);
    expect(rich?.transports?.[0].linkUrl).toBe("https://example.com/");
    expect(rich?.tips?.[0].tone).toBe("neutral");
    expect(rich?.checklist?.[0].essential).toBe(true);

    const cleared = coerceTrip({
      title: "삭제 완료 여행",
      days: [{ date: "2026-12-17", stops: [{ name: "스팟" }] }],
      flights: [],
      transports: [],
      tips: [],
      checklist: [],
    });
    expect(cleared?.flights).toEqual([]);
    expect(cleared?.transports).toEqual([]);
    expect(cleared?.tips).toEqual([]);
    expect(cleared?.checklist).toEqual([]);
  });

  it("handles update_transport linkUrl clearing, delete ops for transport/tip/checklist, and flight limits", () => {
    const { ops: addOps } = normalizeOps(
      [
        {
          op: "add_transport",
          transport: { title: "버스", details: ["1시간"], linkUrl: "https://example.com/bus" },
        },
        {
          op: "add_tip",
          tip: { title: "팁1", bullets: ["내용"], linkUrl: "https://example.com/tip" },
        },
        { op: "add_checklist_item", item: { text: "우산" } },
      ],
      baseTrip,
    );
    const added = applyOps(baseTrip, addOps).trip;
    const transportId = added.transports![0].id;
    const tipId = added.tips![0].id;
    const itemId = added.checklist![0].id;

    const { ops: clearOps, dropped: clearDropped } = normalizeOps(
      [
        { op: "update_transport", transportId, patch: { linkUrl: "" } },
        { op: "update_tip", tipId, patch: { linkUrl: "   " } },
        { op: "update_transport", transportId, patch: { linkUrl: "javascript:alert(1)" } },
      ],
      added,
    );
    expect(clearOps).toHaveLength(2);
    expect(clearDropped).toHaveLength(1);
    const serializedOps = JSON.parse(JSON.stringify(clearOps));
    const cleared = applyOps(added, serializedOps).trip;
    expect(cleared.transports?.[0].linkUrl).toBeUndefined();
    expect(cleared.tips?.[0].linkUrl).toBeUndefined();

    const { ops: delOps, dropped: delDropped } = normalizeOps(
      [
        { op: "delete_transport", transportId },
        { op: "delete_tip", tipId },
        { op: "delete_checklist_item", itemId },
      ],
      cleared,
    );
    expect(delDropped).toEqual([]);
    const deleted = applyOps(cleared, delOps).trip;
    expect(deleted.transports).toEqual([]);
    expect(deleted.tips).toEqual([]);
    expect(deleted.checklist).toEqual([]);

    const manyFlights = Array.from({ length: 22 }, (_, i) => ({
      op: "add_flight",
      flight: { flightNumber: `KE ${100 + i}`, from: "ICN", to: "CTS" },
    }));
    const limitRes = normalizeOps(manyFlights, baseTrip);
    expect(limitRes.ops).toHaveLength(20);
    expect(limitRes.dropped).toHaveLength(2);
  });

  it("recalculates eyebrow and clamps endDate when set_trip updates trip dates", () => {
    const { ops, dropped } = normalizeOps(
      [{ op: "set_trip", trip: { startDate: "2027-01-10", endDate: "2027-01-05" } }],
      baseTrip,
    );
    expect(dropped).toEqual([]);
    const res = applyOps(baseTrip, ops);
    expect(res.trip.startDate).toBe("2027-01-10");
    expect(res.trip.endDate).toBe("2027-01-10");
    expect(res.trip.eyebrow).toBe("2027년 1월 10일 - 1월 10일");
  });
});
