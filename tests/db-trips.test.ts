import { describe, expect, it } from "vitest";
import {
  ConflictError,
  createTripsRepo,
  hydrateSeedDefaults,
  NotFoundError,
  ReadOnlyTripError,
  ValidationError,
} from "@/lib/db/trips";
import { buildStopEditOps, normalizeStopFormValues } from "@/lib/stopOrder";
import { sapporoTrip } from "@/lib/seed/sapporo";
import type { Trip } from "@/lib/types";

function makeInMemorySupabase() {
  const tables = {
    trips: new Map<string, any>(),
    trip_revisions: [] as any[],
    chat_messages: [] as any[],
    share_links: new Map<string, any>(),
  };
  let revSeq = 1;

  return {
    tables,
    async rpc(fn: string, args: Record<string, any>) {
      if (fn === "commit_trip_mutation") {
        const row = tables.trips.get(args.p_id);
        if (!row || row.version !== args.p_expected_version) {
          return { data: [], error: null };
        }
        const nextRow: any = {
          ...row,
          title: args.p_title,
          destination: args.p_destination,
          theme: args.p_theme,
          data: args.p_data,
          version: args.p_expected_version + 1,
          updated_at: args.p_updated_at,
        };
        tables.trips.set(args.p_id, nextRow);
        tables.trip_revisions.push({
          id: revSeq++,
          trip_id: args.p_id,
          version: args.p_expected_version,
          label: args.p_revision_label,
          snapshot: args.p_revision_snapshot,
        });
        const maxRevs = Math.max(args.p_max_revisions ?? 20, 1);
        const keptIds = new Set(
          tables.trip_revisions
            .filter((r) => r.trip_id === args.p_id)
            .sort((a, b) => b.id - a.id)
            .slice(0, maxRevs)
            .map((r) => r.id),
        );
        tables.trip_revisions = tables.trip_revisions.filter(
          (r) => r.trip_id !== args.p_id || keptIds.has(r.id),
        );
        return { data: [nextRow], error: null };
      }

      if (fn === "undo_trip_revision") {
        const row = tables.trips.get(args.p_id);
        if (!row) return { data: [{ status: "trip_not_found", trip: null, label: null }], error: null };
        if (row.version !== args.p_expected_version) {
          return { data: [{ status: "conflict", trip: null, label: null }], error: null };
        }
        const revs = tables.trip_revisions
          .filter((r) => r.trip_id === args.p_id)
          .sort((a, b) => b.id - a.id);
        const latest = revs[0];
        if (!latest) {
          return { data: [{ status: "no_revision", trip: null, label: null }], error: null };
        }
        const snap = latest.snapshot;
        const { title, destination, theme, ...restData } = snap;
        const nextRow: any = {
          ...row,
          title: title || row.title,
          destination: destination ?? row.destination,
          theme: theme || row.theme,
          data: restData,
          version: row.version + 1,
          updated_at: args.p_now,
        };
        tables.trips.set(args.p_id, nextRow);
        tables.trip_revisions = tables.trip_revisions.filter((r) => r.id !== latest.id);
        return { data: [{ status: "ok", trip: nextRow, label: latest.label }], error: null };
      }

      throw new Error(`Unexpected rpc ${fn}`);
    },
    from(name: keyof typeof tables) {
      if (name === "trips") {
        return {
          select: () => ({
            order: async () => ({ data: [...tables.trips.values()], error: null }),
            eq: (_col: string, val: string) => ({
              maybeSingle: async () => ({ data: tables.trips.get(val) ?? null, error: null }),
            }),
            limit: async (n: number) => ({ data: [...tables.trips.values()].slice(0, n), error: null }),
          }),
          insert: async (rows: any | any[]) => {
            const list = Array.isArray(rows) ? rows : [rows];
            for (const r of list) tables.trips.set(r.id, { ...r });
            return { error: null };
          },
          upsert: async (
            rows: any | any[],
            opts?: { onConflict?: string; ignoreDuplicates?: boolean },
          ) => {
            const list = Array.isArray(rows) ? rows : [rows];
            for (const r of list) {
              if (opts?.ignoreDuplicates && tables.trips.has(r.id)) continue;
              tables.trips.set(r.id, { ...r });
            }
            return { error: null };
          },
          update: (patch: any) => ({
            eq: (_c1: string, id: string) => ({
              eq: (_c2: string, ver: number) => ({
                select: () => ({
                  maybeSingle: async () => {
                    const row = tables.trips.get(id);
                    if (!row || row.version !== ver) return { data: null, error: null };
                    const next = { ...row, ...patch };
                    tables.trips.set(id, next);
                    return { data: next, error: null };
                  },
                }),
              }),
              select: () => ({
                maybeSingle: async () => {
                  const row = tables.trips.get(id);
                  if (!row) return { data: null, error: null };
                  const next = { ...row, ...patch };
                  tables.trips.set(id, next);
                  return { data: next, error: null };
                },
              }),
            }),
          }),
          delete: () => ({
            eq: async (_c: string, id: string) => {
              tables.trips.delete(id);
              return { error: null };
            },
          }),
        };
      }
      if (name === "trip_revisions") {
        return {
          insert: async (row: any) => {
            tables.trip_revisions.push({ id: revSeq++, ...row });
            return { error: null };
          },
          select: () => ({
            eq: (_c: string, tripId: string) => ({
              order: () => ({
                limit: (n: number) => {
                  const rows = tables.trip_revisions
                    .filter((r) => r.trip_id === tripId)
                    .sort((a, b) => b.id - a.id)
                    .slice(0, n);
                  return {
                    then: (resolve: (value: { data: any[]; error: null }) => void) => {
                      resolve({ data: rows, error: null });
                    },
                    maybeSingle: async () => ({
                      data: rows[0] ?? null,
                      error: null,
                    }),
                  };
                },
              }),
            }),
          }),
          delete: () => ({
            eq: (col: string, val: string | number) => ({
              then: (resolve: (value: { error: null }) => void) => {
                if (col === "id") {
                  const idx = tables.trip_revisions.findIndex((r) => r.id === val);
                  if (idx >= 0) tables.trip_revisions.splice(idx, 1);
                } else if (col === "trip_id") {
                  tables.trip_revisions = tables.trip_revisions.filter((r) => r.trip_id !== val);
                }
                resolve({ error: null });
              },
              lt: async (_ltCol: string, minId: number) => {
                if (col === "trip_id") {
                  tables.trip_revisions = tables.trip_revisions.filter(
                    (r) => !(r.trip_id === val && r.id < minId),
                  );
                }
                return { error: null };
              },
            }),
          }),
        };
      }
      if (name === "share_links") {
        return {
          insert: async (row: any) => {
            tables.share_links.set(row.token, { ...row });
            return { error: null };
          },
          select: () => ({
            eq: (_c: string, val: string) => ({
              maybeSingle: async () => ({ data: tables.share_links.get(val) ?? null, error: null }),
              order: async () => ({
                data: [...tables.share_links.values()].filter((l) => l.trip_id === val),
                error: null,
              }),
            }),
          }),
          update: (patch: any) => ({
            eq: (_c1: string, token: string) => ({
              eq: async (_c2: string, tripId: string) => {
                const row = tables.share_links.get(token);
                if (row && row.trip_id === tripId) tables.share_links.set(token, { ...row, ...patch });
                return { error: null };
              },
            }),
          }),
        };
      }
      throw new Error(`Unexpected table ${String(name)}`);
    },
  } as any;
}

describe("trips repository", () => {
  it("seeds initial trips once, applies ops with optimistic locking, and undoes", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();
    const list1 = await repo.listTrips();
    expect(list1.map((t: Trip) => t.id)).toEqual(["trip-sapporo", "trip-sydney"]);

    await repo.ensureSeeded();
    expect((await repo.listTrips()).length).toBe(2);

    const sapporo = list1[0];
    const updated = await repo.applyTripOps(
      sapporo.id,
      sapporo.version,
      [{ op: "set_theme", theme: "sakura" }],
      "테마 변경",
    );
    expect(updated.trip.theme).toBe("sakura");
    expect(updated.trip.version).toBe(2);

    await expect(
      repo.applyTripOps(sapporo.id, 1, [{ op: "set_theme", theme: "ocean" }], "충돌 테스트"),
    ).rejects.toBeInstanceOf(ConflictError);

    const undone = await repo.undoTrip(sapporo.id);
    expect(undone.trip.theme).toBe("airbnb");
    expect(undone.trip.version).toBe(3);
  });

  it("does not create an Undo revision for a proposal that already matches the itinerary", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();
    const tripId = "trip-sapporo";

    const result = await repo.applyTripOps(
      tripId, 1, [{ op: "set_theme", theme: "airbnb" }], "proposal", { skipUnchanged: true },
    );

    expect(result).toMatchObject({ applied: 0, trip: { version: 1 } });
    await expect(repo.undoTrip(tripId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rejects proposal Undo after a newer trip change without consuming a revision", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();
    const tripId = "trip-sapporo";
    await repo.applyTripOps(tripId, 1, [{ op: "set_theme", theme: "sakura" }], "proposal");
    await repo.applyTripOps(tripId, 2, [{ op: "set_theme", theme: "ocean" }], "later edit");

    await expect(repo.undoTrip(tripId, 2)).rejects.toBeInstanceOf(ConflictError);
    expect(await repo.getTrip(tripId)).toMatchObject({ theme: "ocean", version: 3 });
    expect(await repo.undoTrip(tripId)).toMatchObject({ label: "later edit", trip: { theme: "sakura" } });
  });

  it("supports multi-revision undo restoring title, destination, and theme across applyTripOps and updateTripMeta", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    const initial = (await repo.getTrip("trip-sapporo"))!;
    const origTitle = initial.title;
    const origDestination = initial.destination;
    const origTheme = initial.theme;

    const step1 = await repo.applyTripOps(
      initial.id,
      initial.version,
      [{ op: "set_trip", patch: { title: "삿포로 수정 1", destination: "오타루" } }],
      "제목 변경",
    );
    expect(step1.trip.title).toBe("삿포로 수정 1");
    expect(step1.trip.destination).toBe("오타루");

    const step2 = await repo.updateTripMeta(step1.trip.id, step1.trip.version, {
      title: "삿포로 메타 2",
      destination: "비에이",
      theme: "ocean",
    });
    expect(step2.title).toBe("삿포로 메타 2");
    expect(step2.destination).toBe("비에이");
    expect(step2.theme).toBe("ocean");

    const undo1 = await repo.undoTrip(initial.id);
    expect(undo1.trip.title).toBe("삿포로 수정 1");
    expect(undo1.trip.destination).toBe("오타루");
    expect(undo1.trip.theme).toBe(origTheme);

    const undo2 = await repo.undoTrip(initial.id);
    expect(undo2.trip.title).toBe(origTitle);
    expect(undo2.trip.destination).toBe(origDestination);
    expect(undo2.trip.theme).toBe(origTheme);
  });

  it("scopes 20-revision trim to the target trip without deleting other trips' revisions", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    const sydney = (await repo.getTrip("trip-sydney"))!;
    await repo.applyTripOps(
      sydney.id,
      sydney.version,
      [{ op: "set_theme", theme: "harbour" }],
      "시드니 테마",
    );

    let sapporo = (await repo.getTrip("trip-sapporo"))!;
    const themes = ["sakura", "ocean", "forest", "sunset"] as const;
    for (let i = 0; i < 23; i++) {
      const res = await repo.applyTripOps(
        sapporo.id,
        sapporo.version,
        [{ op: "set_theme", theme: themes[i % themes.length] }],
        `변경 ${i + 1}`,
      );
      sapporo = res.trip;
    }

    const sapporoRevs = db.tables.trip_revisions.filter((r: any) => r.trip_id === "trip-sapporo");
    const sydneyRevs = db.tables.trip_revisions.filter((r: any) => r.trip_id === "trip-sydney");
    expect(sapporoRevs.length).toBe(20);
    expect(sydneyRevs.length).toBe(1);

    const undoneSydney = await repo.undoTrip("trip-sydney");
    expect(undoneSydney.trip.theme).toBe("airbnb");
  });

  it("does not leave orphan revisions when optimistic lock fails under concurrent race", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    const origRpc = db.rpc.bind(db);
    let bumpOnNextCommit = false;
    db.rpc = async (fn: string, args: Record<string, any>) => {
      if (fn === "commit_trip_mutation" && bumpOnNextCommit) {
        bumpOnNextCommit = false;
        const row = db.tables.trips.get("trip-sapporo");
        if (row) db.tables.trips.set("trip-sapporo", { ...row, version: row.version + 1 });
      }
      return origRpc(fn, args);
    };

    bumpOnNextCommit = true;
    await expect(
      repo.applyTripOps("trip-sapporo", 1, [{ op: "set_theme", theme: "sakura" }], "경합 Op"),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(db.tables.trip_revisions).toHaveLength(0);

    bumpOnNextCommit = true;
    await expect(
      repo.updateTripMeta("trip-sapporo", 2, { title: "경합 메타" }),
    ).rejects.toBeInstanceOf(ConflictError);
    expect(db.tables.trip_revisions).toHaveLength(0);
  });

  it("handles concurrent cold-start ensureSeeded calls idempotently via upsert", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await Promise.all([repo.ensureSeeded(), repo.ensureSeeded(), repo.ensureSeeded()]);
    expect((await repo.listTrips()).length).toBe(2);
  });

  it("creates, resolves, and revokes share links", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();
    const link = await repo.createShareLink("trip-sydney");
    const shared = await repo.getTripByShareToken(link.token);
    expect(shared?.id).toBe("trip-sydney");
    await repo.revokeShareLink("trip-sydney", link.token);
    expect(await repo.getTripByShareToken(link.token)).toBeNull();
  });

  it("propagates undo_trip_revision RPC error and leaves trips and revisions untouched", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();
    await repo.applyTripOps("trip-sapporo", 1, [{ op: "set_theme", theme: "sakura" }], "테마");

    const origRpc = db.rpc.bind(db);
    db.rpc = async (fn: string, args: Record<string, any>) => {
      if (fn === "undo_trip_revision") {
        return { data: null, error: new Error("revision delete failed") };
      }
      return origRpc(fn, args);
    };

    await expect(repo.undoTrip("trip-sapporo")).rejects.toThrow("revision delete failed");
    expect((await repo.getTrip("trip-sapporo"))?.theme).toBe("sakura");
    expect(db.tables.trip_revisions).toHaveLength(1);
  });

  it("blocks edits, ops, undo, and delete for past trips while allowing visited and share links", async () => {
    const db = makeInMemorySupabase();
    let currentDay = "2026-12-01";
    const repo = createTripsRepo(db, { todayIso: () => currentDay });
    await repo.ensureSeeded();

    const sydney = (await repo.getTrip("trip-sydney"))!;
    await expect(
      repo.updateTripMeta(sydney.id, sydney.version, { title: "수정 시도" }),
    ).rejects.toBeInstanceOf(ReadOnlyTripError);
    await expect(
      repo.applyTripOps(sydney.id, sydney.version, [{ op: "set_theme", theme: "ocean" }], "테마"),
    ).rejects.toBeInstanceOf(ReadOnlyTripError);
    await expect(repo.undoTrip(sydney.id)).rejects.toBeInstanceOf(ReadOnlyTripError);
    await expect(repo.deleteTrip(sydney.id)).rejects.toBeInstanceOf(ReadOnlyTripError);

    const visitedUpdated = await repo.updateVisited(sydney.id, ["sy-d1:sy-d1-s1"]);
    expect(visitedUpdated.visited).toEqual(["sy-d1:sy-d1-s1"]);
    const link = await repo.createShareLink(sydney.id);
    expect((await repo.getTripByShareToken(link.token))?.id).toBe(sydney.id);
    await repo.revokeShareLink(sydney.id, link.token);

    // Sapporo ends 2026-12-20: editable on 2026-12-20, locked starting 2026-12-21
    currentDay = "2026-12-20";
    const sapporo = (await repo.getTrip("trip-sapporo"))!;
    const okEdit = await repo.applyTripOps(
      sapporo.id,
      sapporo.version,
      [{ op: "set_theme", theme: "sakura" }],
      "종료 당일 수정",
    );
    expect(okEdit.trip.theme).toBe("sakura");

    currentDay = "2026-12-21";
    await expect(
      repo.applyTripOps(sapporo.id, okEdit.trip.version, [{ op: "set_theme", theme: "ocean" }], "종료 후 수정"),
    ).rejects.toBeInstanceOf(ReadOnlyTripError);
  });

  it("hydrates missing summary/tips/checklist on legacy trip-sapporo rows once without overriding explicit edits", async () => {
    const db = makeInMemorySupabase();
    // Simulate a legacy Supabase row created before flights/tips/checklist existed
    db.tables.trips.set("trip-sapporo", {
      id: "trip-sapporo",
      title: "🇯🇵 삿포로",
      destination: "삿포로, 홋카이도",
      theme: "airbnb",
      data: {
        eyebrow: "2026년 12월 17일 - 12월 20일",
        startDate: "2026-12-17",
        endDate: "2026-12-20",
        heroImage: "",
        hotel: { name: "Granbell", displayName: "그랑벨", query: "Granbell" },
        days: [{ id: "sp-d1", date: "2026-12-17", title: "1일차", summary: "", travelMode: "transit", stops: [] }],
      },
      visited: [],
      version: 1,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });

    const repo = createTripsRepo(db as any, { todayIso: () => "2026-12-06" });
    const loaded = await repo.getTrip("trip-sapporo");
    expect(loaded?.flights?.length).toBeGreaterThanOrEqual(2);
    expect(loaded?.transports?.length).toBeGreaterThanOrEqual(1);
    expect(loaded?.tips?.length).toBeGreaterThanOrEqual(4);
    expect(loaded?.checklist?.length).toBeGreaterThanOrEqual(12);

    const listed = await repo.listTrips();
    const listedSapporo = listed.find((t) => t.id === "trip-sapporo");
    expect(listedSapporo?.flights?.length).toBeGreaterThanOrEqual(2);

    // Deleting all flights persists [] and must NOT re-hydrate them on next read
    const deleteOps = loaded!.flights!.map((f) => ({ op: "delete_flight" as const, flightId: f.id }));
    const { trip: afterDelete } = await repo.applyTripOps("trip-sapporo", 1, deleteOps, "항공편 삭제");
    expect(afterDelete.flights).toEqual([]);
    expect(afterDelete.transports?.length).toBeGreaterThanOrEqual(1);
    expect(afterDelete.tips?.length).toBeGreaterThanOrEqual(4);
    expect(afterDelete.checklist?.length).toBeGreaterThanOrEqual(12);

    const reloaded = await repo.getTrip("trip-sapporo");
    expect(reloaded?.flights).toEqual([]);

    // updateTripMeta preserves explicit [] and other hydrated fields
    const afterMeta = await repo.updateTripMeta("trip-sapporo", reloaded!.version, { title: "🇯🇵 삿포로 수정" });
    expect(afterMeta.flights).toEqual([]);
    expect(afterMeta.tips?.length).toBeGreaterThanOrEqual(4);

    // Undo meta edit, then undo flight deletion to restore pre-delete snapshot (with hydrated flights!)
    await repo.undoTrip("trip-sapporo");
    const { trip: undone } = await repo.undoTrip("trip-sapporo");
    expect(undone.flights?.length).toBeGreaterThanOrEqual(2);
    expect(undone.transports?.length).toBeGreaterThanOrEqual(1);
    expect(undone.tips?.length).toBeGreaterThanOrEqual(4);
    expect(undone.checklist?.length).toBeGreaterThanOrEqual(12);
  });

  it("initializes empty flights, transports, tips, and checklist arrays on newly created trips", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db as any, { todayIso: () => "2026-12-06" });
    const created = await repo.createTrip({
      title: "도쿄",
      destination: "도쿄, 일본",
      startDate: "2026-12-25",
      endDate: "2026-12-27",
      hotelName: "호텔",
      theme: "airbnb",
      heroImage: "",
    });
    expect(created.flights).toEqual([]);
    expect(created.transports).toEqual([]);
    expect(created.tips).toEqual([]);
    expect(created.checklist).toEqual([]);

    const fetched = await repo.getTrip(created.id);
    expect(fetched?.flights).toEqual([]);
    expect(fetched?.transports).toEqual([]);
    expect(fetched?.tips).toEqual([]);
    expect(fetched?.checklist).toEqual([]);
  });

  it("hydrateSeedDefaults only fills undefined fields for seeded trips with defaults", () => {
    const customSapporo = {
      id: "trip-sapporo",
      title: "삿포로",
      destination: "삿포로",
      theme: "airbnb" as const,
      eyebrow: "",
      heroImage: "",
      hotel: { name: "H", displayName: "H", query: "H" },
      days: [],
      flights: [],
      tips: undefined,
      visited: [],
      version: 1,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    const hydrated = hydrateSeedDefaults(customSapporo);
    expect(hydrated.flights).toEqual([]);
    expect(hydrated.transports?.length).toBe(sapporoTrip.transports?.length);
    expect(hydrated.tips?.length).toBe(sapporoTrip.tips?.length);
    expect(hydrated.checklist?.length).toBe(sapporoTrip.checklist?.length);
    expect(hydrated.aiConstraints?.length).toBeGreaterThan(0);
    expect(hydrated.aiConstraints).toEqual(sapporoTrip.aiConstraints);

    // Explicit empty aiConstraints is preserved instead of re-hydrating from seed
    const explicitEmpty = hydrateSeedDefaults({ ...customSapporo, aiConstraints: [] });
    expect(explicitEmpty.aiConstraints).toEqual([]);

    // Calling again returns same object reference (no-op)
    expect(hydrateSeedDefaults(hydrated)).toBe(hydrated);

    // Non-seeded trip is untouched
    const other = { ...customSapporo, id: "trip-custom", flights: undefined };
    expect(hydrateSeedDefaults(other)).toBe(other);
  });

  it("commits a Stop edit and move in one revision and restores both with one undo", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();
    const originalTrip = (await repo.getTrip("trip-sapporo"))!;
    const day = originalTrip.days[0];
    const stop = day.stops[0];
    const values = normalizeStopFormValues({
      ...stop, tagsInput: stop.tags.join(", "), booked: !!stop.booked, free: !!stop.free,
      name: "새 이름",
    });

    const ops = buildStopEditOps(day, stop, values, 1);
    const result = await repo.applyTripOps(originalTrip.id, originalTrip.version, ops);
    expect(result.trip.days[0].stops[1]).toMatchObject({ id: stop.id, name: "새 이름" });
    expect(result.applied).toBe(2);
    expect(result.trip.version).toBe(originalTrip.version + 1);
    expect(db.tables.trip_revisions).toHaveLength(1);
    const restored = await repo.undoTrip(originalTrip.id);
    expect(restored.trip.days).toEqual(originalTrip.days);
  });

  it("reads trips table exactly once during applyTripOps", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    let tripSelectCount = 0;
    const origFrom = db.from.bind(db);
    db.from = (name: any) => {
      const table = origFrom(name);
      if (name === "trips") {
        const origSelect = table.select;
        table.select = (...args: any[]) => {
          tripSelectCount += 1;
          return origSelect(...args);
        };
      }
      return table;
    };

    const res = await repo.applyTripOps(
      "trip-sapporo",
      1,
      [{ op: "set_theme", theme: "sakura" }],
      "테마 변경",
    );
    expect(res.trip.theme).toBe("sakura");
    expect(tripSelectCount).toBe(1);
  });

  it("enforces NotFoundError, ReadOnlyTripError, ConflictError before normalizing ops, and throws ValidationError when no valid ops remain", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-12-01" });
    await repo.ensureSeeded();

    await expect(
      repo.applyTripOps("missing-trip", 1, [], "없는 여행"),
    ).rejects.toBeInstanceOf(NotFoundError);

    await expect(
      repo.applyTripOps("trip-sydney", 999, [], "지난 여행"),
    ).rejects.toBeInstanceOf(ReadOnlyTripError);

    await repo.applyTripOps("trip-sapporo", 1, [{ op: "set_theme", theme: "sakura" }], "버전 증가");
    await expect(
      repo.applyTripOps(
        "trip-sapporo",
        1,
        [{ op: "delete_stop", dayId: "deleted-day", stopId: "deleted-stop" }],
        "구버전 충돌",
      ),
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      repo.applyTripOps("trip-sapporo", 2, [], "빈 변경"),
    ).rejects.toThrowError(new ValidationError("적용할 변경이 없습니다."));

    await expect(
      repo.applyTripOps(
        "trip-sapporo",
        2,
        [{ op: "set_theme", theme: "not-a-theme" }],
        "잘못된 테마",
      ),
    ).rejects.toThrowError(ValidationError);

    try {
      await repo.applyTripOps(
        "trip-sapporo",
        2,
        [{ op: "set_theme", theme: "not-a-theme" }],
        "잘못된 테마",
      );
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as Error).message).toContain("없는 테마 이름");
    }

    expect(db.tables.trip_revisions.filter((r: any) => r.trip_id === "trip-sapporo")).toHaveLength(1);
  });

  it("normalizes untrusted rawOps in applyTripOps and returns dropped warnings alongside applied changes", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    const res = await repo.applyTripOps(
      "trip-sapporo",
      1,
      [
        { op: "set_theme", theme: "sakura" },
        { op: "delete_stop", dayId: "missing-day", stopId: "missing-stop" },
      ],
      "혼합 변경",
    );

    expect(res.trip.theme).toBe("sakura");
    expect(res.trip.version).toBe(2);
    expect(res.applied).toBe(1);
    expect(res.warnings).toContain("없는 장소를 삭제하려 해 건너뛰었습니다.");
  });

  it("trims revisions to 20 during updateTripMeta just like applyTripOps", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    let sapporo = (await repo.getTrip("trip-sapporo"))!;
    for (let i = 0; i < 23; i++) {
      sapporo = await repo.updateTripMeta("trip-sapporo", sapporo.version, {
        title: `삿포로 메타 ${i + 1}`,
      });
    }

    const sapporoRevs = db.tables.trip_revisions.filter((r: any) => r.trip_id === "trip-sapporo");
    expect(sapporoRevs).toHaveLength(20);
    expect(sapporoRevs[0].version).toBe(4);
  });

  it("commits applyTripOps via single commit_trip_mutation RPC without direct trip_revisions queries", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    let revisionTableTouches = 0;
    let commitRpcCalls = 0;
    const origFrom = db.from.bind(db);
    const origRpc = db.rpc.bind(db);
    db.from = (name: any) => {
      if (name === "trip_revisions") revisionTableTouches += 1;
      return origFrom(name);
    };
    db.rpc = async (fn: string, args: Record<string, any>) => {
      if (fn === "commit_trip_mutation") commitRpcCalls += 1;
      return origRpc(fn, args);
    };

    const res = await repo.applyTripOps("trip-sapporo", 1, [{ op: "set_theme", theme: "ocean" }]);
    expect(res.trip.theme).toBe("ocean");
    expect(commitRpcCalls).toBe(1);
    expect(revisionTableTouches).toBe(0);
  });

  it("applies identical length caps, date clamping, and heroImage sanitization in updateTripMeta", async () => {
    const db = makeInMemorySupabase();
    const repo = createTripsRepo(db, { todayIso: () => "2026-01-01" });
    await repo.ensureSeeded();

    const longTitle = "가".repeat(150);
    const updated = await repo.updateTripMeta("trip-sapporo", 1, {
      title: longTitle,
      startDate: "2027-02-10",
      endDate: "2027-02-01",
      heroImage: "javascript:alert(1)",
      hotelName: "나".repeat(150),
    });

    expect(updated.title).toHaveLength(120);
    expect(updated.hotel.name).toHaveLength(120);
    expect(updated.startDate).toBe("2027-02-10");
    expect(updated.endDate).toBe("2027-02-10");
    expect(updated.eyebrow).toBe("2027년 2월 10일 - 2월 10일");
    expect(updated.heroImage).toBe(sapporoTrip.heroImage);
  });
});
