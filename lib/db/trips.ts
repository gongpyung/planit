import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateRange, daysInRange, isPastTrip, monthDay, safeHeroUrl, todayKstIso } from "../format";
import { newId } from "../ids";
import { applyOps, coerceTrip, normalizeOps } from "../ops";
import { SEED_TRIPS } from "../seed";
import type { ThemeId, Trip, TripData } from "../types";
import { getSupabaseAdmin } from "./client";

export class ConflictError extends Error {
  constructor(message = "다른 기기에서 먼저 일정이 수정되었습니다. 새로고침 후 다시 시도해 주세요.") {
    super(message);
  }
}

export class ReadOnlyTripError extends Error {
  constructor(message = "지난 여행은 수정하거나 삭제할 수 없습니다.") {
    super(message);
  }
}

export class ValidationError extends Error {}

export class NotFoundError extends Error {}

export type CreateTripInput = {
  title: string;
  destination: string;
  startDate: string;
  endDate: string;
  hotelName: string;
  theme: ThemeId;
  heroImage: string;
};

type TripRow = {
  id: string;
  title: string;
  destination: string;
  theme: ThemeId;
  data: TripData;
  visited: string[];
  version: number;
  created_at: string;
  updated_at: string;
};

type RevisionSnapshot = TripData & {
  theme?: ThemeId;
  title?: string;
  destination?: string;
};

const SEED_MAP = new Map(SEED_TRIPS.map((t) => [t.id, t]));

export function hydrateSeedDefaults(trip: Trip): Trip {
  const seed = SEED_MAP.get(trip.id);
  if (!seed) return trip;
  const flights = trip.flights === undefined ? seed.flights : trip.flights;
  const transports = trip.transports === undefined ? seed.transports : trip.transports;
  const tips = trip.tips === undefined ? seed.tips : trip.tips;
  const checklist = trip.checklist === undefined ? seed.checklist : trip.checklist;
  const aiConstraints = trip.aiConstraints === undefined ? seed.aiConstraints : trip.aiConstraints;
  if (
    flights === trip.flights &&
    transports === trip.transports &&
    tips === trip.tips &&
    checklist === trip.checklist &&
    aiConstraints === trip.aiConstraints
  ) {
    return trip;
  }
  return { ...trip, flights, transports, tips, checklist, aiConstraints };
}

function rowToTrip(row: TripRow): Trip {
  return hydrateSeedDefaults({
    id: row.id,
    title: row.title,
    destination: row.destination,
    theme: row.theme,
    eyebrow: row.data.eyebrow,
    startDate: row.data.startDate,
    endDate: row.data.endDate,
    heroImage: row.data.heroImage,
    hotel: row.data.hotel,
    days: row.data.days,
    flights: row.data.flights,
    transports: row.data.transports,
    tips: row.data.tips,
    checklist: row.data.checklist,
    aiConstraints: row.data.aiConstraints,
    visited: Array.isArray(row.visited) ? row.visited : [],
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  });
}

function tripToData(trip: Trip): TripData {
  return {
    eyebrow: trip.eyebrow,
    startDate: trip.startDate,
    endDate: trip.endDate,
    heroImage: trip.heroImage,
    hotel: trip.hotel,
    days: trip.days,
    ...(trip.flights !== undefined ? { flights: trip.flights } : {}),
    ...(trip.transports !== undefined ? { transports: trip.transports } : {}),
    ...(trip.tips !== undefined ? { tips: trip.tips } : {}),
    ...(trip.checklist !== undefined ? { checklist: trip.checklist } : {}),
    ...(trip.aiConstraints !== undefined ? { aiConstraints: trip.aiConstraints } : {}),
  };
}

function tripToSnapshot(trip: Trip): RevisionSnapshot {
  return {
    ...tripToData(trip),
    theme: trip.theme,
    title: trip.title,
    destination: trip.destination,
  };
}

function tripToRow(trip: Trip): TripRow {
  return {
    id: trip.id,
    title: trip.title,
    destination: trip.destination,
    theme: trip.theme,
    data: tripToData(trip),
    visited: trip.visited,
    version: trip.version,
    created_at: trip.createdAt,
    updated_at: trip.updatedAt,
  };
}

async function recordRevision(
  db: SupabaseClient,
  id: string,
  version: number,
  label: string,
  snapshot: RevisionSnapshot,
  trim = false,
): Promise<void> {
  const { error: revErr } = await db.from("trip_revisions").insert({
    trip_id: id,
    version,
    label,
    snapshot,
  });
  if (revErr) throw revErr;

  if (!trim) return;

  const { data: recent } = await db
    .from("trip_revisions")
    .select("id")
    .eq("trip_id", id)
    .order("id", { ascending: false })
    .limit(20);
  if (recent && recent.length === 20) {
    const oldestKeptId = (recent[recent.length - 1] as { id: number }).id;
    await db.from("trip_revisions").delete().eq("trip_id", id).lt("id", oldestKeptId);
  }
}

const TRIP_DISPLAY_ORDER: Record<string, number> = {
  "trip-sapporo": 0,
  "trip-sydney": 1,
};

function tripDisplayRank(id: string): number {
  return TRIP_DISPLAY_ORDER[id] ?? 2;
}

export function createTripsRepo(
  db: SupabaseClient,
  options?: { todayIso?: () => string },
) {
  const getTodayIso = options?.todayIso ?? todayKstIso;

  function assertEditable(trip: Trip) {
    if (isPastTrip(trip, getTodayIso())) {
      throw new ReadOnlyTripError();
    }
  }

  return {
    async ensureSeeded(): Promise<void> {
      const { data, error } = await db.from("trips").select("id").limit(1);
      if (error) throw error;
      if (data && data.length > 0) return;
      const { error: upsertError } = await db
        .from("trips")
        .upsert(SEED_TRIPS.map(tripToRow), { onConflict: "id", ignoreDuplicates: true });
      if (upsertError) throw upsertError;
    },

    async listTrips(): Promise<Trip[]> {
      await this.ensureSeeded();
      const { data, error } = await db.from("trips").select("*").order("created_at", { ascending: true });
      if (error) throw error;
      return (data as TripRow[])
        .map(rowToTrip)
        .sort((a, b) => tripDisplayRank(a.id) - tripDisplayRank(b.id));
    },

    async getTrip(id: string): Promise<Trip | null> {
      const { data, error } = await db.from("trips").select("*").eq("id", id).maybeSingle();
      if (error) throw error;
      return data ? rowToTrip(data as TripRow) : null;
    },

    async createTrip(input: CreateTripInput): Promise<Trip> {
      const now = new Date().toISOString();
      const startDate = input.startDate;
      const endDate = input.endDate < startDate ? startDate : input.endDate;
      const dates = daysInRange(startDate, endDate);
      const list = dates.length > 0 ? dates : [startDate];
      const hotelLabel = input.hotelName.trim() || "숙소";

      const trip: Trip = {
        id: newId("trip"),
        title: input.title.trim() || "새 여행",
        destination: input.destination.trim(),
        eyebrow: dateRange(startDate, endDate),
        startDate,
        endDate,
        heroImage: safeHeroUrl(input.heroImage),
        theme: input.theme,
        hotel: { name: hotelLabel, displayName: hotelLabel, query: hotelLabel },
        days: list.map((date, idx) => ({
          id: newId("day"),
          date,
          title: idx === 0 ? "도착" : idx === list.length - 1 ? "귀국" : `${monthDay(date)} 일정`,
          summary: "",
          travelMode: "walking",
          stops: [],
        })),
        flights: [],
        transports: [],
        tips: [],
        checklist: [],
        visited: [],
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const { error } = await db.from("trips").insert(tripToRow(trip));
      if (error) throw error;
      return trip;
    },

    async importTrips(rawTrips: unknown[]): Promise<Trip[]> {
      const existing = await this.listTrips();
      const used = new Set(existing.map((t) => t.id));
      const added: Trip[] = [];
      for (const raw of rawTrips) {
        const coerced = coerceTrip(raw);
        if (!coerced) continue;
        const id = used.has(coerced.id) ? newId("trip") : coerced.id;
        used.add(id);
        added.push({ ...coerced, id, version: 1, updatedAt: new Date().toISOString() });
      }
      if (added.length === 0) return [];
      const { error } = await db.from("trips").insert(added.map(tripToRow));
      if (error) throw error;
      return added;
    },

    async updateTripMeta(
      id: string,
      expectedVersion: number,
      patch: Partial<Pick<Trip, "title" | "destination" | "startDate" | "endDate" | "heroImage" | "theme">> & {
        hotelName?: string;
      },
    ): Promise<Trip> {
      const current = await this.getTrip(id);
      if (!current) throw new NotFoundError("여행을 찾을 수 없습니다.");
      assertEditable(current);
      if (current.version !== expectedVersion) throw new ConflictError();

      const nextHotelName = patch.hotelName?.trim();
      const nextStart = patch.startDate ?? current.startDate;
      const nextEnd = patch.endDate ?? current.endDate;
      const datesChanged = nextStart !== current.startDate || nextEnd !== current.endDate;

      const updated: Trip = {
        ...current,
        title: patch.title?.trim() || current.title,
        destination: patch.destination !== undefined ? patch.destination.trim() : current.destination,
        startDate: nextStart,
        endDate: nextEnd,
        eyebrow: datesChanged && nextStart && nextEnd ? dateRange(nextStart, nextEnd) : current.eyebrow,
        heroImage: patch.heroImage !== undefined ? safeHeroUrl(patch.heroImage) : current.heroImage,
        theme: patch.theme ?? current.theme,
        hotel: nextHotelName
          ? { ...current.hotel, name: nextHotelName, displayName: nextHotelName, query: nextHotelName }
          : current.hotel,
        version: current.version + 1,
        updatedAt: new Date().toISOString(),
      };

      const { data, error } = await db
        .from("trips")
        .update({
          title: updated.title,
          destination: updated.destination,
          theme: updated.theme,
          data: tripToData(updated),
          version: updated.version,
          updated_at: updated.updatedAt,
        })
        .eq("id", id)
        .eq("version", expectedVersion)
        .select("*")
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new ConflictError();

      await recordRevision(db, id, current.version, "여행 정보 수정", tripToSnapshot(current));
      return rowToTrip(data as TripRow);
    },

    async deleteTrip(id: string): Promise<void> {
      const all = await this.listTrips();
      const current = all.find((t) => t.id === id);
      if (!current) throw new NotFoundError("여행을 찾을 수 없습니다.");
      assertEditable(current);
      if (all.length <= 1) throw new ConflictError("마지막 남은 여행은 삭제할 수 없습니다.");
      const { error } = await db.from("trips").delete().eq("id", id);
      if (error) throw error;
    },

    async applyTripOps(
      id: string,
      expectedVersion: number,
      rawOps: unknown,
      label = "일정 변경",
    ): Promise<{ trip: Trip; applied: number; warnings: string[] }> {
      const current = await this.getTrip(id);
      if (!current) throw new NotFoundError("여행을 찾을 수 없습니다.");
      assertEditable(current);
      if (current.version !== expectedVersion) throw new ConflictError();

      const { ops, dropped } = normalizeOps(rawOps, current);
      if (ops.length === 0) {
        throw new ValidationError(dropped[0] || "적용할 변경이 없습니다.");
      }

      const result = applyOps(current, ops);
      if (result.applied === 0) {
        return { trip: current, applied: 0, warnings: [...dropped, ...result.warnings] };
      }

      const nextTrip: Trip = { ...result.trip, version: current.version + 1 };
      const { data, error } = await db
        .from("trips")
        .update({
          title: nextTrip.title,
          destination: nextTrip.destination,
          theme: nextTrip.theme,
          data: tripToData(nextTrip),
          version: nextTrip.version,
          updated_at: nextTrip.updatedAt,
        })
        .eq("id", id)
        .eq("version", expectedVersion)
        .select("*")
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new ConflictError();

      await recordRevision(db, id, current.version, label, tripToSnapshot(current), true);
      return {
        trip: rowToTrip(data as TripRow),
        applied: result.applied,
        warnings: [...dropped, ...result.warnings],
      };
    },

    async undoTrip(id: string): Promise<{ trip: Trip; label: string }> {
      const current = await this.getTrip(id);
      if (!current) throw new NotFoundError("여행을 찾을 수 없습니다.");
      assertEditable(current);

      const { data: rev, error: revErr } = await db
        .from("trip_revisions")
        .select("*")
        .eq("trip_id", id)
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (revErr) throw revErr;
      if (!rev) throw new NotFoundError("되돌릴 변경 이력이 없습니다.");

      const snap = rev.snapshot as RevisionSnapshot;
      const nextVersion = current.version + 1;
      const now = new Date().toISOString();

      const { data, error } = await db
        .from("trips")
        .update({
          title: snap.title ?? current.title,
          destination: snap.destination ?? current.destination,
          theme: snap.theme ?? current.theme,
          data: {
            eyebrow: snap.eyebrow,
            startDate: snap.startDate,
            endDate: snap.endDate,
            heroImage: snap.heroImage,
            hotel: snap.hotel,
            days: snap.days,
            ...(snap.flights !== undefined ? { flights: snap.flights } : {}),
            ...(snap.transports !== undefined ? { transports: snap.transports } : {}),
            ...(snap.tips !== undefined ? { tips: snap.tips } : {}),
            ...(snap.checklist !== undefined ? { checklist: snap.checklist } : {}),
            ...(snap.aiConstraints !== undefined ? { aiConstraints: snap.aiConstraints } : {}),
          },
          version: nextVersion,
          updated_at: now,
        })
        .eq("id", id)
        .eq("version", current.version)
        .select("*")
        .maybeSingle();

      if (error) throw error;
      if (!data) throw new ConflictError();
      const { error: revDeleteErr } = await db.from("trip_revisions").delete().eq("id", rev.id);
      if (revDeleteErr) throw revDeleteErr;
      return { trip: rowToTrip(data as TripRow), label: rev.label as string };
    },

    async updateVisited(id: string, visited: string[]): Promise<Trip> {
      const clean = [...new Set(visited.filter((v) => typeof v === "string" && v.length < 120))].slice(0, 500);
      const { data, error } = await db
        .from("trips")
        .update({ visited: clean, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select("*")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new NotFoundError("여행을 찾을 수 없습니다.");
      return rowToTrip(data as TripRow);
    },

    async createShareLink(tripId: string): Promise<{ token: string; tripId: string; createdAt: string }> {
      const token = randomBytes(24).toString("base64url");
      const createdAt = new Date().toISOString();
      const { error } = await db.from("share_links").insert({
        token,
        trip_id: tripId,
        expires_at: null,
        revoked_at: null,
        created_at: createdAt,
      });
      if (error) throw error;
      return { token, tripId, createdAt };
    },

    async listShareLinks(tripId: string): Promise<Array<{ token: string; createdAt: string; revokedAt: string | null }>> {
      const { data, error } = await db
        .from("share_links")
        .select("token, created_at, revoked_at")
        .eq("trip_id", tripId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        token: r.token,
        createdAt: r.created_at,
        revokedAt: r.revoked_at,
      }));
    },

    async revokeShareLink(tripId: string, token: string): Promise<void> {
      const { error } = await db
        .from("share_links")
        .update({ revoked_at: new Date().toISOString() })
        .eq("token", token)
        .eq("trip_id", tripId);
      if (error) throw error;
    },

    async getTripByShareToken(token: string): Promise<Trip | null> {
      const { data, error } = await db.from("share_links").select("*").eq("token", token).maybeSingle();
      if (error) throw error;
      if (!data || data.revoked_at) return null;
      if (data.expires_at && new Date(data.expires_at).getTime() <= Date.now()) return null;
      return this.getTrip(data.trip_id as string);
    },
  };
}

export function defaultTripsRepo() {
  return createTripsRepo(getSupabaseAdmin());
}
