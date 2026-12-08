import { randomBytes } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateRange, daysInRange, isPastTrip, monthDay, safeHeroUrl, todayKstIso } from "../format";
import { newId } from "../ids";
import { applyOps, applyTripMetaPatch, coerceTrip, normalizeOps, normalizeTripMetaPatch } from "../ops";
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

const MAX_REVISIONS_PER_TRIP = 20;

async function commitTripMutation(
  db: SupabaseClient,
  current: Trip,
  updated: Trip,
  label: string,
): Promise<Trip> {
  const { data, error } = await db.rpc("commit_trip_mutation", {
    p_id: current.id,
    p_expected_version: current.version,
    p_title: updated.title,
    p_destination: updated.destination,
    p_theme: updated.theme,
    p_data: tripToData(updated),
    p_updated_at: updated.updatedAt,
    p_revision_label: label,
    p_revision_snapshot: tripToSnapshot(current),
    p_max_revisions: MAX_REVISIONS_PER_TRIP,
  });

  if (error) throw error;
  const row = (Array.isArray(data) ? data[0] : data) as TripRow | undefined;
  if (!row) throw new ConflictError();
  return rowToTrip(row);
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

      const metaPatch = normalizeTripMetaPatch(patch);
      const patched = applyTripMetaPatch(current, metaPatch);
      const nextHotelName = patch.hotelName?.trim().slice(0, 120);

      const updated: Trip = {
        ...patched,
        theme: patch.theme ?? current.theme,
        hotel: nextHotelName
          ? { ...current.hotel, name: nextHotelName, displayName: nextHotelName, query: nextHotelName }
          : current.hotel,
        version: current.version + 1,
        updatedAt: new Date().toISOString(),
      };

      return commitTripMutation(db, current, updated, "여행 정보 수정");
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
      { skipUnchanged = false } = {},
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

      if (skipUnchanged && isDeepStrictEqual(tripToSnapshot(current), tripToSnapshot(result.trip))) {
        return { trip: current, applied: 0, warnings: ["이미 일정에 반영된 내용입니다.", ...dropped, ...result.warnings] };
      }

      const nextTrip: Trip = { ...result.trip, version: current.version + 1 };
      const committed = await commitTripMutation(db, current, nextTrip, label);
      return {
        trip: committed,
        applied: result.applied,
        warnings: [...dropped, ...result.warnings],
      };
    },

    async undoTrip(id: string, expectedVersion?: number): Promise<{ trip: Trip; label: string }> {
      const current = await this.getTrip(id);
      if (!current) throw new NotFoundError("여행을 찾을 수 없습니다.");
      assertEditable(current);

      const { data, error } = await db.rpc("undo_trip_revision", {
        p_id: id,
        p_expected_version: expectedVersion ?? current.version,
        p_now: new Date().toISOString(),
      });
      if (error) throw error;

      const row = (Array.isArray(data) ? data[0] : data) as
        | { status?: string; trip?: TripRow | null; label?: string | null }
        | undefined;
      if (!row || row.status === "trip_not_found") {
        throw new NotFoundError("여행을 찾을 수 없습니다.");
      }
      if (row.status === "conflict") {
        throw new ConflictError();
      }
      if (row.status === "no_revision" || !row.trip) {
        throw new NotFoundError("되돌릴 변경 이력이 없습니다.");
      }

      return { trip: rowToTrip(row.trip), label: row.label || "최근 변경" };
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
