"use client";

import { useEffect, type CSSProperties } from "react";
import {
  isPastTrip,
  safeHeroUrl,
  tripCountdownBadge,
  tripDisplayTitle,
  tripFlagCode,
  tripEyebrowDates,
} from "@/lib/format";
import { LABELS } from "@/lib/labels";
import { TripFlag } from "./TripFlag";
import type { Trip } from "@/lib/types";

export type TripHeaderProps = {
  trip: Trip;
};

export function TripHeader({ trip }: TripHeaderProps) {
  const heroTitle = tripDisplayTitle(trip);
  useEffect(() => {
    document.documentElement.dataset.theme = trip.theme || "airbnb";
    document.title = heroTitle ? `${heroTitle} · Planit` : "Planit · 여행 일정 플래너";
  }, [trip.theme, heroTitle]);
  const heroUrl = safeHeroUrl(trip.heroImage);
  const totalStops = trip.days.reduce((sum, day) => sum + day.stops.length, 0);
  const eyebrowDates = tripEyebrowDates(trip);
  const eyebrowText =
    trip.destination && eyebrowDates
      ? `${trip.destination} · ${eyebrowDates}`
      : trip.destination || eyebrowDates;
  const hotelLabel = trip.hotel.displayName || trip.hotel.name;
  const durationLabel =
    trip.days.length > 1
      ? `${trip.days.length - 1}박 ${trip.days.length}일`
      : `${trip.days.length}일`;
  const isPast = isPastTrip(trip);
  const countdown = tripCountdownBadge(trip);
  const summaryChips = isPast
    ? [durationLabel, `${totalStops}개 장소`, "지난 여행"]
    : [durationLabel, `${totalStops}개 장소`];

  return (
    <header className="trip-header" aria-label="여행 개요">
      <div className="trip-header__content">
        <div className="trip-overview">
          {eyebrowText ? <p className="eyebrow">{eyebrowText}</p> : null}
          <div className="trip-title-row">
            <h1>
              <TripFlag code={tripFlagCode(trip)} />
              {heroTitle}
            </h1>
            {countdown ? (
              <span
                className={`dday-badge is-${countdown.tone}`}
                aria-label={`출발 카운트다운 ${countdown.label}`}
              >
                {countdown.label}
              </span>
            ) : null}
          </div>
          {hotelLabel ? (
            <p className="hotel">{`${LABELS.hotelPrefix}: ${hotelLabel}`}</p>
          ) : null}
          <div className="trip-summary-strip" role="group" aria-label="여행 요약">
            <div className="trip-summary">
              {summaryChips.map((chip) => (
                <span key={chip} className="trip-summary__chip">
                  {chip}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="hero-photo" aria-hidden="true">
          <div
            className="hero-media"
            style={
              {
                "--hero-image": heroUrl ? `url("${heroUrl}")` : "none",
              } as CSSProperties
            }
          />
        </div>
      </div>
    </header>
  );
}
