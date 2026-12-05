"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { DayChips } from "@/components/CategoryFilter";
import { DayNav } from "@/components/DayNav";
import { ItineraryList } from "@/components/ItineraryList";
import { MapPanel } from "@/components/MapPanel";
import { TripHeader } from "@/components/TripHeader";
import { ColorModeButton } from "@/components/ColorModeButton";
import { LABELS } from "@/lib/labels";
import type { Trip } from "@/lib/types";
import {
  readLocalVisited,
  visitedStopKey,
  writeLocalVisited,
} from "@/lib/useTrips";

export function SharedTripClient({
  initialTrip,
  initialError = "",
}: {
  initialTrip: Trip | null;
  initialError?: string;
}) {
  const trip = initialTrip;
  const [activeDay, setActiveDay] = useState("all");
  const [selectedStop, setSelectedStop] = useState<{ dayId: string; stopId: string } | null>(
    null,
  );
  const [inlineMapStop, setInlineMapStop] = useState<{ dayId: string; stopId: string } | null>(
    null,
  );
  const [visited, setVisited] = useState<string[]>(() => initialTrip?.visited ?? []);
  const itineraryRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!trip?.id) return;
    const saved = readLocalVisited(trip.id);
    if (saved !== null) {
      setVisited(saved);
    }
  }, [trip?.id]);

  useEffect(() => {
    document.documentElement.dataset.theme = trip?.theme || "airbnb";
  }, [trip?.theme]);

  const effectiveActiveDay = useMemo(() => {
    if (!trip) return "all";
    if (activeDay !== "all" && trip.days.some((d) => d.id === activeDay)) {
      return activeDay;
    }
    return "all";
  }, [trip, activeDay]);

  const resolvedDay = useMemo(
    () => trip?.days.find((d) => d.id === selectedStop?.dayId) ?? null,
    [trip, selectedStop],
  );

  const resolvedStop = useMemo(
    () => resolvedDay?.stops.find((s) => s.id === selectedStop?.stopId) ?? null,
    [resolvedDay, selectedStop],
  );

  function handleSelectDay(dayId: string, scrollIntoView = false) {
    setActiveDay(dayId);
    if (dayId !== "all" && resolvedDay && resolvedDay.id !== dayId) {
      setSelectedStop(null);
    }
    setInlineMapStop(null);
    if (scrollIntoView) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      itineraryRef.current?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "start",
      });
    }
  }

  function handleToggleVisited(dayId: string, stopId: string) {
    if (!trip) return;
    const key = visitedStopKey(dayId, stopId);
    setVisited((prev) => {
      const next = prev.includes(key)
        ? prev.filter((item) => item !== key)
        : [...prev, key];
      writeLocalVisited(trip.id, next);
      return next;
    });
  }

  if (!trip) {
    return (
      <div className="app-shell">
        <div className="empty-state" style={{ paddingTop: "64px" }}>
          <h1 style={{ fontSize: "1.5rem", maxWidth: "none", margin: "0 auto 12px" }}>
            공유 일정을 찾을 수 없습니다
          </h1>
          <p>{initialError || "만료되었거나 취소된 공유 링크일 수 있습니다."}</p>
          <Link href="/" className="btn btn--primary" style={{ marginTop: "12px" }}>
            내 여행으로 돌아가기
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <div className="shared-toolbar">
        <ColorModeButton />
      </div>
      <TripHeader trip={trip} />

      <main className="planner">
        <DayNav
          days={trip.days}
          activeDay={effectiveActiveDay}
          onSelectDay={handleSelectDay}
        />

        <section ref={itineraryRef} className="itinerary" aria-label="공유 세부 일정">
          <div className="section-heading">
            <div>
              <p className="eyebrow">{LABELS.itineraryEyebrow}</p>
              <h2>{LABELS.itineraryHeading}</h2>
            </div>
            {effectiveActiveDay !== "all" ? (
              <div className="section-heading__actions">
                <button
                  type="button"
                  className="compact-link"
                  onClick={() => handleSelectDay("all")}
                >
                  전체 보기
                </button>
              </div>
            ) : null}
          </div>

          <DayChips
            days={trip.days}
            activeDay={effectiveActiveDay}
            onSelectDay={(dayId) => handleSelectDay(dayId, true)}
          />

          <ItineraryList
            days={trip.days}
            hotel={trip.hotel}
            activeDay={effectiveActiveDay}
            selectedStop={
              resolvedDay && resolvedStop
                ? { dayId: resolvedDay.id, stopId: resolvedStop.id }
                : null
            }
            inlineMapStop={inlineMapStop}
            visited={visited}
            isEditor={false}
            onSelectStop={(dayId, stopId) => {
              setSelectedStop({ dayId, stopId });
              const isMobile =
                typeof window !== "undefined" &&
                Boolean(window.matchMedia?.("(max-width: 720px)").matches);
              setInlineMapStop((prev) =>
                isMobile && prev?.dayId === dayId && prev?.stopId === stopId
                  ? null
                  : { dayId, stopId },
              );
            }}
            onCloseInlineMap={() => setInlineMapStop(null)}
            onToggleVisited={handleToggleVisited}
          />
        </section>

        <MapPanel hotel={trip.hotel} day={resolvedDay} stop={resolvedStop} />
      </main>
    </div>
  );
}
