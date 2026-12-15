import { describe, expect, it } from "vitest";
import { hasCoords } from "@/lib/dayRoute";
import { sapporoTrip } from "@/lib/seed/sapporo";
import { sydneyTrip } from "@/lib/seed/sydney";

describe("seed trip coordinates", () => {
  it("has valid hotel and stop coordinates across all seed trips", () => {
    for (const trip of [sapporoTrip, sydneyTrip]) {
      expect(hasCoords(trip.hotel), `${trip.id} hotel`).toBe(true);
      for (const day of trip.days) {
        for (const stop of day.stops) {
          expect(hasCoords(stop), `${trip.id}:${day.id}:${stop.id} (${stop.name})`).toBe(true);
        }
      }
    }
  });
});
