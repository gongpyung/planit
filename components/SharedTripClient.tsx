"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChecklistView } from "@/components/ChecklistView";
import { ColorModeButton } from "@/components/ColorModeButton";
import { DayNav } from "@/components/DayNav";
import { DayRouteModal } from "@/components/DayRouteModal";
import { ItineraryList } from "@/components/ItineraryList";
import { MapPanel } from "@/components/MapPanel";
import { SummaryView } from "@/components/SummaryView";
import { TipsView } from "@/components/TipsView";
import { TripHeader } from "@/components/TripHeader";
import { TripTabs } from "@/components/TripTabs";
import { defaultTabForTrip } from "@/lib/format";
import { LABELS } from "@/lib/labels";
import type { Trip, TripTab } from "@/lib/types";
import {
  checklistCheckedKey,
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
  const [activeTab, setActiveTab] = useState<TripTab>(() =>
    initialTrip ? defaultTabForTrip(initialTrip) : "summary",
  );
  const [activeDay, setActiveDay] = useState("all");
  const [selectedStop, setSelectedStop] = useState<{ dayId: string; stopId: string } | null>(
    null,
  );
  const [inlineMapStop, setInlineMapStop] = useState<{ dayId: string; stopId: string } | null>(
    null,
  );
  const [routeModalDayId, setRouteModalDayId] = useState<string | null>(null);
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

  function handleSelectTab(tab: TripTab) {
    setActiveTab(tab);
    if (tab !== "itinerary") {
      setInlineMapStop(null);
      setRouteModalDayId(null);
    }
  }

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

  function toggleLocalEntry(key: string) {
    if (!trip) return;
    setVisited((prev) => {
      const next = prev.includes(key)
        ? prev.filter((item) => item !== key)
        : [...prev, key];
      writeLocalVisited(trip.id, next);
      return next;
    });
  }

  function handleToggleVisited(dayId: string, stopId: string) {
    toggleLocalEntry(visitedStopKey(dayId, stopId));
  }

  function handleSelectStopFromMap(dayId: string, stopId: string) {
    setSelectedStop({ dayId, stopId });
    if (typeof window !== "undefined") {
      const el = document.getElementById(`stop-${stopId}`);
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el?.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    }
  }

  function handleToggleChecklistItem(itemId: string) {
    toggleLocalEntry(checklistCheckedKey(itemId));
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

  const checklistItems = trip.checklist ?? [];
  const visitedSet = new Set(visited);
  const checkedChecklistIds = checklistItems
    .filter((item) => visitedSet.has(checklistCheckedKey(item.id)))
    .map((item) => item.id);
  const checklistProgress = {
    done: checkedChecklistIds.length,
    total: checklistItems.length,
  };

  return (
    <div className="app-shell">
      <div className="shared-toolbar">
        <ColorModeButton />
      </div>
      <TripHeader trip={trip} />
      <TripTabs
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        checklistProgress={checklistProgress}
      />

      {activeTab === "summary" ? (
        <SummaryView
          trip={trip}
          isEditor={false}
          checklistDone={checklistProgress.done}
          checklistTotal={checklistProgress.total}
          onGoTab={handleSelectTab}
        />
      ) : null}

      {activeTab === "itinerary" ? (
        <main className="planner">
          <DayNav
            days={trip.days}
            activeDay={effectiveActiveDay}
            onSelectDay={handleSelectDay}
          />

          <section ref={itineraryRef} className="itinerary" aria-label="공유 세부 일정">
            <div className="section-heading">
              <div>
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
              onExpandDayRoute={(dayId) => setRouteModalDayId(dayId)}
            />
          </section>

          <MapPanel
            days={trip.days}
            hotel={trip.hotel}
            activeDay={effectiveActiveDay}
            day={resolvedDay}
            stop={resolvedStop}
            visited={visited}
            isEditor={false}
            onSelectStop={handleSelectStopFromMap}
            onClearStop={() => {
              setSelectedStop(null);
              setInlineMapStop(null);
            }}
            onExpandMap={(dayId) => setRouteModalDayId(dayId)}
          />
        </main>
      ) : null}

      {activeTab === "tips" ? (
        <TipsView tips={trip.tips ?? []} isEditor={false} />
      ) : null}

      {activeTab === "checklist" ? (
        <ChecklistView
          items={checklistItems}
          checkedIds={checkedChecklistIds}
          isEditor={false}
          isSyncedToDb={false}
          onToggleItem={handleToggleChecklistItem}
        />
      ) : null}

      <DayRouteModal
        open={Boolean(routeModalDayId)}
        days={trip.days}
        hotel={trip.hotel}
        focusedDayId={routeModalDayId}
        selectedStopId={resolvedStop?.id ?? null}
        visited={visited}
        isEditor={false}
        onClose={() => setRouteModalDayId(null)}
        onSelectFocusedDay={(dayId) => setRouteModalDayId(dayId)}
        onSelectStop={handleSelectStopFromMap}
      />
    </div>
  );
}
