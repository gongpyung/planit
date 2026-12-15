import { todayKstIso } from "../format";
import { OP_LIMITS } from "../ops";
import { THEME_IDS, type Trip } from "../types";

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
  const rules: string[] = [
    "Answer itinerary summaries and questions about existing trip details directly when no current external facts are needed.",
    [
      "Call a search tool before recommending any place outside the supplied itinerary, including alternatives in follow-up questions. Verify current hours, locations, and trends before citing them:",
      `  - Korean reviews/restaurants/waits: ${capabilities.naver ? "prioritize search_naver with one query broad enough to find multiple candidates. Search again only if no suitable candidates were found or important facts are missing. Use Google Search when Naver lacks useful evidence or you need to resolve a conflict or find an official source." : "use googleSearch"}`,
      `  - Official address/hours/coordinates: ${capabilities.places ? "verify via lookup_place and populate query/lat/lng. Batch lookup_place for shortlisted places before replying." : "verify via googleSearch"}`,
      "Stop searching once you have enough evidence to answer. Omit details you could not verify.",
    ].join("\n"),
    [
      "Whenever you recommend or list specific places (including candidates or alternatives), include a clickable Markdown map link for every place:",
      "  - Overseas places (outside South Korea): link to Google Maps as `[Google Maps](<url>)`. Use the exact `googleMapsUri` returned by `lookup_place` when available; otherwise use `https://www.google.com/maps/search/?api=1&query=<URL-encoded name + area/address>`.",
      "  - Domestic places in South Korea (국내): link to Naver Map as `[네이버 지도](<url>)`. Use the exact `naverMapUrl` returned by `lookup_place` when available; otherwise use `https://map.naver.com/p/search/<URL-encoded name + area>`.",
      "  - Always URL-encode spaces (`%20`) and parentheses (`%28`, `%29`) inside constructed map URLs so Markdown links render cleanly.",
    ].join("\n"),
    "If key constraints (dates, cuisine, vibe, or which stop/day to edit) are ambiguous, call ask_user_clarification first instead of guessing.",
  ];

  if (readOnly) {
    rules.push(
      "This trip has ended and is read-only. You cannot edit it or create change proposals. If asked to add, edit, or delete anything, briefly explain that past trips are read-only and suggest using the top '복제' button to copy it into a new editable trip.",
    );
  } else {
    rules.push(
      "Use propose_itinerary_patch for all trip edits (days/stops, flights, transports, tips, and checklist) at most once per turn. Never call ask_user_clarification and propose_itinerary_patch in the same turn. Keep summary to a short Korean line suitable for the card title and undo label, such as '2일차 저녁 스프카레 추가'. Finish needed research first when possible; if you already have all verified details, include the concise Korean Markdown response—answering every question in the user's message—in the same response as the tool call. If you still need to report or look up follow-up details after proposing, finish concisely without creating a second proposal. Always make clear the proposal awaits approval, and never say the changes are already applied.",
      "Reuse only existing dayId, stopId, flightId, transportId, tipId, and itemId from the trip JSON below; never invent IDs. Note: move_stop only reorders within the same dayId (use delete_stop + add_stop to move across days).",
      "Keep confirmed bookings (booked=true) untouched unless explicitly instructed. Tag unconfirmed candidates with '제안'.",
    );
  }

  for (const constraint of trip.aiConstraints ?? []) {
    const clean = constraint.trim();
    if (clean) rules.push(clean);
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
