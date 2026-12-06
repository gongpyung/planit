import { todayKstIso } from "../format";
import { OP_LIMITS } from "../ops";
import { THEME_IDS, type Trip } from "../types";

export function isSapporoTrip(trip: Pick<Trip, "id" | "title" | "destination">): boolean {
  if (trip.id === "trip-sapporo") return true;
  const text = `${trip.title} ${trip.destination}`.toLowerCase();
  return text.includes("삿포로") || text.includes("sapporo");
}

export function compactTrip(trip: Trip) {
  return {
    title: trip.title.slice(0, 120),
    destination: trip.destination.slice(0, 120),
    theme: trip.theme,
    ...(trip.startDate ? { startDate: trip.startDate } : {}),
    ...(trip.endDate ? { endDate: trip.endDate } : {}),
    hotel: {
      name: trip.hotel.name.slice(0, 120),
      displayName: trip.hotel.displayName.slice(0, 120),
      ...(trip.hotel.query ? { query: trip.hotel.query.slice(0, 160) } : {}),
      ...(trip.hotel.address ? { address: trip.hotel.address.slice(0, 160) } : {}),
      ...(trip.hotel.note ? { note: trip.hotel.note.slice(0, 200) } : {}),
      ...(trip.hotel.lat !== undefined && trip.hotel.lng !== undefined
        ? { lat: trip.hotel.lat, lng: trip.hotel.lng }
        : {}),
    },
    days: trip.days.slice(0, OP_LIMITS.daysPerTrip).map((day) => ({
      id: day.id,
      date: day.date,
      title: day.title.slice(0, 120),
      ...(day.summary ? { summary: day.summary.slice(0, 200) } : {}),
      travelMode: day.travelMode,
      stops: day.stops.slice(0, OP_LIMITS.stopsPerDay).map((stop) => ({
        id: stop.id,
        time: stop.time.slice(0, 24),
        name: stop.name.slice(0, 120),
        category: stop.category.slice(0, 30),
        ...(stop.query ? { query: stop.query.slice(0, 160) } : {}),
        ...(stop.lat !== undefined && stop.lng !== undefined
          ? { lat: stop.lat, lng: stop.lng }
          : {}),
        ...(stop.note ? { note: stop.note.slice(0, 200) } : {}),
        ...(stop.tags.length > 0 ? { tags: stop.tags.slice(0, OP_LIMITS.tags) } : {}),
        ...(stop.booked ? { booked: true } : {}),
        ...(stop.free ? { free: true } : {}),
      })),
    })),
    flights: (trip.flights ?? []).slice(0, OP_LIMITS.flights).map((f) => ({
      id: f.id,
      label: f.label.slice(0, 120),
      airline: f.airline.slice(0, 120),
      flightNumber: f.flightNumber.slice(0, 30),
      date: f.date.slice(0, 24),
      from: f.from.slice(0, 120),
      to: f.to.slice(0, 120),
      departTime: f.departTime.slice(0, 24),
      arriveTime: f.arriveTime.slice(0, 24),
      ...(f.duration ? { duration: f.duration.slice(0, 24) } : {}),
      ...(f.terminal ? { terminal: f.terminal.slice(0, 120) } : {}),
      ...(f.note ? { note: f.note.slice(0, 200) } : {}),
    })),
    transports: (trip.transports ?? []).slice(0, OP_LIMITS.transports).map((t) => ({
      id: t.id,
      title: t.title.slice(0, 120),
      ...(t.subtitle ? { subtitle: t.subtitle.slice(0, 120) } : {}),
      ...(t.badge ? { badge: t.badge.slice(0, 30) } : {}),
      ...(t.tags.length > 0 ? { tags: t.tags.slice(0, OP_LIMITS.tags) } : {}),
      ...(t.details.length > 0 ? { details: t.details.slice(0, OP_LIMITS.bullets).map((d) => d.slice(0, 200)) } : {}),
      ...(t.linkUrl ? { linkUrl: t.linkUrl.slice(0, 200) } : {}),
      ...(t.linkLabel ? { linkLabel: t.linkLabel.slice(0, 80) } : {}),
    })),
    tips: (trip.tips ?? []).slice(0, OP_LIMITS.tips).map((tip) => ({
      id: tip.id,
      category: tip.category.slice(0, 30),
      title: tip.title.slice(0, 120),
      ...(tip.badge ? { badge: tip.badge.slice(0, 30) } : {}),
      ...(tip.tone ? { tone: tip.tone } : {}),
      ...(tip.bullets.length > 0 ? { bullets: tip.bullets.slice(0, OP_LIMITS.bullets).map((b) => b.slice(0, 200)) } : {}),
      ...(tip.location ? { location: tip.location.slice(0, 120) } : {}),
      ...(tip.linkUrl ? { linkUrl: tip.linkUrl.slice(0, 200) } : {}),
      ...(tip.linkLabel ? { linkLabel: tip.linkLabel.slice(0, 80) } : {}),
    })),
    checklist: (trip.checklist ?? []).slice(0, OP_LIMITS.checklist).map((item) => ({
      id: item.id,
      category: item.category.slice(0, 30),
      text: item.text.slice(0, 240),
      ...(item.note ? { note: item.note.slice(0, 200) } : {}),
      ...(item.essential ? { essential: true } : {}),
    })),
  };
}

export function buildSystemPrompt(
  trip: Trip,
  capabilities: { naver: boolean; places: boolean; readOnly?: boolean },
  today = new Date(),
): string {
  const todayIso = todayKstIso(today);
  const readOnly = Boolean(capabilities.readOnly);
  const efficiencyParts = [
    capabilities.naver ? "2-3 focused search_naver queries" : null,
    capabilities.places ? "lookup_place only for the final 3-4 candidates" : null,
  ].filter(Boolean);

  const rules: string[] = [
    [
      "Verify places, hours, locations, and current trends with search tools before recommending:",
      `  - Korean reviews/restaurants/waits: ${capabilities.naver ? "prioritize search_naver + cross-check with googleSearch" : "use googleSearch"}`,
      `  - Official address/hours/coordinates: ${capabilities.places ? "verify via lookup_place and populate query/lat/lng" : "verify via googleSearch"}`,
      `  - Stay efficient: ${efficiencyParts.length > 0 ? `${efficiencyParts.join(", ")}, then wrap up concisely.` : "run focused googleSearch queries and wrap up concisely."}`,
    ].join("\n"),
    "If key constraints (dates, cuisine, vibe, or which stop/day to edit) are ambiguous, call ask_user_clarification first instead of guessing.",
  ];

  if (readOnly) {
    rules.push(
      "This trip has ended and is read-only. You cannot edit it or create change proposals. If asked to add, edit, or delete anything, briefly explain that past trips are read-only and suggest using the top '복제' button to copy it into a new editable trip.",
    );
  } else {
    rules.push(
      "Use propose_itinerary_patch for all trip edits (days/stops, flights, transports, tips, and checklist). Never call ask_user_clarification and propose_itinerary_patch in the same turn. Write a concise Korean markdown summary with reasons and key info, and state that the proposal awaits user approval—never say changes are already applied.",
      "Reuse only existing dayId, stopId, flightId, transportId, tipId, and itemId from the trip JSON below; never invent IDs. Note: move_stop only reorders within the same dayId (use delete_stop + add_stop to move across days).",
      "Keep confirmed bookings (booked=true) untouched unless explicitly instructed. Tag unconfirmed candidates with '제안'.",
    );
  }

  if (isSapporoTrip(trip)) {
    rules.push(
      [
        "Pregnancy safety (companion/wife is pregnant): apply by default to all food and activity suggestions.",
        "  - Food: exclude raw food (sashimi, sushi, kaisendon, raw oysters, raw egg, yukhoe, etc.), undercooked meat, alcohol/bar/izakaya-centric picks, unpasteurized cheese, and high-caffeine focus; prefer fully cooked dishes and decaf/non-alcoholic options.",
        "  - Activities/pacing: avoid onsen/public baths/saunas, strenuous activities, long walks, excessive stairs, and snowy/icy treks; prefer indoor rest spaces and relaxed pacing.",
      ].join("\n"),
    );
  }

  rules.push(
    readOnly
      ? `Today (KST): ${todayIso}.`
      : `Trip theme presets for set_theme (distinct from UI light/dark color mode): ${THEME_IDS.join(", ")}. Today (KST): ${todayIso}.`,
  );

  return [
    readOnly
      ? "You are Planit's travel research & guide assistant. Always reply concisely and accurately in Korean."
      : "You are Planit's travel research & itinerary agent. Always reply concisely and accurately in Korean.",
    "",
    "Rules:",
    ...rules.map((rule, idx) => `${idx + 1}. ${rule}`),
    "",
    "Trip JSON:",
    JSON.stringify(compactTrip(trip)),
  ].join("\n");
}
