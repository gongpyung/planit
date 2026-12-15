"use client";

import { useEffect, useState } from "react";
import { buildDayRouteModel, formatRouteDistance, resolveFocusedDay } from "@/lib/dayRoute";
import { monthDay, weekday } from "@/lib/format";
import { LABELS } from "@/lib/labels";
import { googleEmbedUrl, googleRouteUrl, googleSearchUrl } from "@/lib/maps";
import type { Day, Hotel, Stop } from "@/lib/types";
import { DayRouteMapCanvas } from "./DayRouteMapCanvas";
import { Icon } from "./Icon";

export function tagClass(tag: string, stop: Pick<Stop, "booked" | "free">): string {
  const value = String(tag ?? "");
  if (stop.booked || value.includes("예약")) return "tag is-booked";
  if (stop.free || value.includes("무료") || value.includes("자유")) return "tag is-free";
  return "tag";
}

export function StopDetails({
  day,
  stop,
  hotel,
  showStopName = false,
}: {
  day: Day;
  stop: Stop;
  hotel: Hotel;
  showStopName?: boolean;
}) {
  const placeQuery = stop.query || stop.name;
  const hotelQuery = hotel.query || hotel.name;
  const fromHotelUrl = hotelQuery
    ? googleRouteUrl([{ query: hotelQuery }, { query: placeQuery }], day.travelMode, placeQuery)
    : googleSearchUrl(placeQuery);
  const todayRouteUrl = googleRouteUrl(day.stops, day.travelMode, hotelQuery || placeQuery);
  const dayWeekday = weekday(day.date);
  const dayDateLabel = dayWeekday ? `${monthDay(day.date)} (${dayWeekday})` : monthDay(day.date);

  return (
    <>
      {showStopName ? (
        <>
          <h3 className="map-details__title">{stop.name}</h3>
          <p className="map-details__text">
            {dayDateLabel} · {stop.category}
          </p>
        </>
      ) : (
        <h3 className="map-details__title">
          {dayDateLabel} · {stop.category}
        </h3>
      )}
      {stop.note ? <p className="map-details__text">{stop.note}</p> : null}
      {stop.tags.length > 0 ? (
        <div className="tag-row">
          {stop.tags.map((tag, idx) => (
            <span key={`${tag}-${idx}`} className={tagClass(tag, stop)}>
              {tag}
            </span>
          ))}
        </div>
      ) : null}
      <div className="map-actions">
        <a
          className="place-link"
          href={googleSearchUrl(placeQuery)}
          target="_blank"
          rel="noreferrer"
        >
          {LABELS.openPlace}
        </a>
        <a className="place-link" href={fromHotelUrl} target="_blank" rel="noreferrer">
          {LABELS.routeFromHotel}
        </a>
        <a className="place-link" href={todayRouteUrl} target="_blank" rel="noreferrer">
          {LABELS.todayRoute}
        </a>
      </div>
    </>
  );
}

export function DayPills({
  days,
  focusedDayId,
  ariaLabel,
  onSelectDay,
}: {
  days: readonly Day[];
  focusedDayId: string | null;
  ariaLabel: string;
  onSelectDay: (dayId: string) => void;
}) {
  return (
    <div className="map-day-pills" role="tablist" aria-label={ariaLabel}>
      {days.map((d, idx) => {
        const isSelected = focusedDayId === d.id;
        return (
          <button
            key={d.id}
            type="button"
            role="tab"
            aria-selected={isSelected}
            className={`map-day-pill${isSelected ? " is-active" : ""}`}
            onClick={() => onSelectDay(d.id)}
          >
            {idx + 1}
            {LABELS.daySuffix}
          </button>
        );
      })}
    </div>
  );
}

export function MissingCoordsBanner({
  missingStops,
  missingHotel = false,
  hotelName,
  dayId,
  isEditor,
  geocodingDayId,
  onBackfillDayCoords,
}: {
  missingStops: ReadonlyArray<{ stopId: string; order: number; name: string }>;
  missingHotel?: boolean;
  hotelName?: string;
  dayId: string | null;
  isEditor: boolean;
  geocodingDayId: string | null;
  onBackfillDayCoords?: (dayId: string) => void;
}) {
  const totalMissing = missingStops.length + (missingHotel ? 1 : 0);
  if (totalMissing === 0) return null;
  const missingLabels = missingStops.map((s) => `${s.order}. ${s.name}`);
  if (missingHotel) {
    const resolvedHotel = hotelName?.trim();
    missingLabels.push(resolvedHotel && resolvedHotel !== "숙소" ? `숙소(${resolvedHotel})` : "숙소");
  }
  return (
    <div className="route-map__missing">
      <p className="route-map__missing-text">
        위치 미확인 장소 {totalMissing}곳: {missingLabels.join(", ")}
      </p>
      {isEditor && dayId && onBackfillDayCoords ? (
        <button
          type="button"
          className="route-map__missing-btn"
          disabled={geocodingDayId === dayId}
          onClick={() => onBackfillDayCoords(dayId)}
        >
          {geocodingDayId === dayId ? LABELS.findingCoords : LABELS.findCoords}
        </button>
      ) : null}
    </div>
  );
}

export type MapPanelProps = {
  days?: Day[];
  hotel: Hotel;
  activeDay?: string;
  day?: Day | null;
  stop?: Stop | null;
  visited?: Set<string> | string[];
  activeCategories?: Set<string> | string[];
  isEditor?: boolean;
  geocodingDayId?: string | null;
  onSelectStop?: (dayId: string, stopId: string) => void;
  onBackfillDayCoords?: (dayId: string) => void;
  onExpandMap?: (focusedDayId: string) => void;
};

export function MapPanel({
  days = [],
  hotel,
  activeDay = "all",
  day = null,
  stop = null,
  visited = [],
  activeCategories = [],
  isEditor = false,
  geocodingDayId = null,
  onSelectStop,
  onBackfillDayCoords,
  onExpandMap,
}: MapPanelProps) {
  const [preferredDayId, setPreferredDayId] = useState<string | null>(null);
  const [fitTrigger, setFitTrigger] = useState(0);

  // Reset pill override when Stop selection or activeDay changes so clicking a Stop focuses its Day.
  useEffect(() => {
    setPreferredDayId(null);
  }, [day?.id, stop?.id, activeDay]);

  const effectiveDays = days.length > 0 ? days : day ? [day] : [];
  const focusedDay = resolveFocusedDay(
    effectiveDays,
    activeDay,
    day?.id ?? null,
    preferredDayId,
  );
  const focusedDayIndex = focusedDay
    ? effectiveDays.findIndex((item) => item.id === focusedDay.id)
    : -1;

  const selectedStopId =
    focusedDay && day && stop && focusedDay.id === day.id ? stop.id : null;

  const model = buildDayRouteModel({
    day: focusedDay,
    hotel,
    selectedStopId,
    visited,
    activeCategories,
  });

  const hotelQuery = hotel.query || hotel.name;
  const hotelLabel = hotel.displayName || hotel.name || "지도";
  const activeQuery = stop && selectedStopId ? stop.query || stop.name : hotelQuery;
  const useIframeFallback = Boolean(
    model.pins.length === 0 && !model.hotelPin && selectedStopId && stop && activeQuery,
  );

  const externalUrl = focusedDay
    ? googleRouteUrl(focusedDay.stops, focusedDay.travelMode, hotelQuery || activeQuery)
    : activeQuery
      ? googleSearchUrl(activeQuery)
      : "";

  const focusedDayDate = focusedDay ? monthDay(focusedDay.date) : "";
  const focusedDayLabel = focusedDay
    ? `${focusedDayIndex + 1}일${focusedDayDate ? ` · ${focusedDayDate}` : ""}`
    : hotelLabel;
  const headerTitle =
    stop && selectedStopId
      ? stop.name
      : focusedDay
        ? `${focusedDayIndex + 1}일 ${LABELS.dayRouteMap}`
        : hotelLabel;
  const subtitle = focusedDay
    ? `${focusedDayLabel} · 표시 ${model.pins.length}/${focusedDay.stops.length}곳${
        model.totalDistanceMeters > 0 ? ` · 직선 ${formatRouteDistance(model.totalDistanceMeters)}` : ""
      }`
    : undefined;

  return (
    <section className="map-panel" aria-label="지도">
      <div className="map-panel__inner">
        <div className="map-toolbar">
          <div className="map-toolbar__top">
            <div className="map-toolbar__title">
              <h2>{headerTitle}</h2>
              {subtitle ? <p className="map-toolbar__subtitle">{subtitle}</p> : null}
            </div>
            {externalUrl ? (
              <a
                className="map-open-link"
                href={externalUrl}
                target="_blank"
                rel="noreferrer"
              >
                {LABELS.openInGoogleMaps}
              </a>
            ) : null}
          </div>

          {activeDay === "all" && effectiveDays.length > 1 ? (
            <DayPills
              days={effectiveDays}
              focusedDayId={focusedDay?.id ?? null}
              ariaLabel="지도 일차 선택"
              onSelectDay={setPreferredDayId}
            />
          ) : null}

          {!useIframeFallback && focusedDay && (model.fitPoints.length > 0 || onExpandMap) ? (
            <div className="route-map__controls">
              {model.fitPoints.length > 0 ? (
                <button
                  type="button"
                  className="route-map__btn"
                  onClick={() => setFitTrigger((c) => c + 1)}
                >
                  <Icon name="locateFixed" size={14} />
                  {LABELS.fitRoute}
                </button>
              ) : null}
              {onExpandMap ? (
                <button
                  type="button"
                  className="route-map__btn"
                  onClick={() => onExpandMap(focusedDay.id)}
                >
                  <Icon name="maximize" size={14} />
                  {LABELS.expandMap}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="map-frame-wrap">
          {useIframeFallback && stop ? (
            <iframe
              title={`${stop.name} Google Maps`}
              src={googleEmbedUrl(activeQuery)}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          ) : model.fitPoints.length > 0 ? (
            <DayRouteMapCanvas
              model={model}
              selectedStopId={selectedStopId}
              fitTrigger={fitTrigger}
              variant="panel"
              onSelectStop={(dayId, stopId) => onSelectStop?.(dayId, stopId)}
            />
          ) : (
            <p className="empty-state">좌표가 등록된 장소를 추가하면 루트 지도가 표시됩니다.</p>
          )}
        </div>

        <MissingCoordsBanner
          missingStops={model.missingStops}
          missingHotel={model.missingHotel}
          hotelName={hotel.displayName || hotel.name}
          dayId={focusedDay?.id ?? null}
          isEditor={isEditor}
          geocodingDayId={geocodingDayId}
          onBackfillDayCoords={onBackfillDayCoords}
        />

        <div className="map-details">
          {day && stop && selectedStopId ? (
            <StopDetails day={day} stop={stop} hotel={hotel} />
          ) : (
            <>
              <h3 className="map-details__title">
                {focusedDay ? `${focusedDayIndex + 1}일 · ${focusedDay.title}` : hotelLabel}
              </h3>
              {focusedDay?.summary ? (
                <p className="map-details__text">{focusedDay.summary}</p>
              ) : hotel.address || hotel.note ? (
                <p className="map-details__text">{hotel.address || hotel.note}</p>
              ) : (
                <p className="map-details__text">일정에서 장소를 선택하면 상세 경로를 볼 수 있습니다.</p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
