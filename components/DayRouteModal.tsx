"use client";

import { useState } from "react";
import { buildDayRouteModel, formatRouteDistance, resolveFocusedDay } from "@/lib/dayRoute";
import { monthDay, weekday } from "@/lib/format";
import { LABELS } from "@/lib/labels";
import { googleSearchUrl } from "@/lib/maps";
import type { Day, Hotel } from "@/lib/types";
import { DayRouteMapCanvas } from "./DayRouteMapCanvas";
import { Icon } from "./Icon";
import { DayPills, MissingCoordsBanner, StopDetails } from "./MapPanel";
import { Modal } from "./Modal";

export type DayRouteModalProps = {
  open: boolean;
  days: Day[];
  hotel: Hotel;
  focusedDayId: string | null;
  selectedStopId?: string | null;
  visited: Set<string> | string[];
  activeCategories?: Set<string> | string[];
  isEditor?: boolean;
  geocodingDayId?: string | null;
  onClose: () => void;
  onSelectFocusedDay?: (dayId: string) => void;
  onSelectStop: (dayId: string, stopId: string) => void;
  onBackfillDayCoords?: (dayId: string) => void;
};

/** Fullscreen-style Day route modal with day-switching pills, Leaflet canvas, and stop details. */
export function DayRouteModal({
  open,
  days,
  hotel,
  focusedDayId,
  selectedStopId = null,
  visited,
  activeCategories,
  isEditor = false,
  geocodingDayId = null,
  onClose,
  onSelectFocusedDay,
  onSelectStop,
  onBackfillDayCoords,
}: DayRouteModalProps) {
  const [fitTrigger, setFitTrigger] = useState(0);

  const focusedDay = resolveFocusedDay(days, "all", null, focusedDayId);
  const focusedDayIndex = focusedDay ? days.findIndex((d) => d.id === focusedDay.id) : -1;
  const model = buildDayRouteModel({
    day: focusedDay,
    hotel,
    selectedStopId,
    visited,
    activeCategories,
  });

  const activeStop =
    focusedDay && selectedStopId
      ? focusedDay.stops.find((s) => s.id === selectedStopId) ?? null
      : null;

  const activeStopQuery = activeStop ? (activeStop.query || activeStop.name).trim() : "";
  const selectedStopMapUrl =
    model.fitPoints.length > 0 && activeStopQuery ? googleSearchUrl(activeStopQuery) : "";
  const dayDate = focusedDay ? monthDay(focusedDay.date) : "";
  const dayWeekday = focusedDay ? weekday(focusedDay.date) : "";
  const dayDateLabel = dayDate && dayWeekday ? `${dayDate} (${dayWeekday})` : dayDate;
  const title = focusedDay
    ? `${focusedDayIndex + 1}일 ${LABELS.dayRouteMap}${dayDateLabel ? ` · ${dayDateLabel}` : ""}`
    : LABELS.dayRouteMap;

  return (
    <Modal open={open} title={title} onClose={onClose} className="modal-panel--map">
      <div className="route-modal">
        <div className="route-modal__bar">
          {days.length > 1 && onSelectFocusedDay ? (
            <DayPills
              days={days}
              focusedDayId={focusedDay?.id ?? null}
              ariaLabel="일차별 루트 전환"
              onSelectDay={onSelectFocusedDay}
            />
          ) : (
            <span className="map-toolbar__subtitle">
              장소 {model.pins.length}/{focusedDay?.stops.length ?? 0}곳
              {model.totalDistanceMeters > 0
                ? ` · 직선 총 ${formatRouteDistance(model.totalDistanceMeters)}`
                : ""}
            </span>
          )}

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
            {selectedStopMapUrl ? (
              <a
                className="route-map__btn map-open-link"
                href={selectedStopMapUrl}
                target="_blank"
                rel="noreferrer"
              >
                <Icon name="externalLink" size={14} />
                {LABELS.openInGoogleMaps}
              </a>
            ) : null}
          </div>
        </div>

        {model.fitPoints.length > 0 ? (
          <DayRouteMapCanvas
            model={model}
            selectedStopId={activeStop?.id ?? null}
            fitTrigger={fitTrigger}
            variant="modal"
            onSelectStop={onSelectStop}
          />
        ) : (
          <p className="empty-state">좌표가 등록된 장소를 추가하면 루트 지도가 표시됩니다.</p>
        )}

        <MissingCoordsBanner
          missingStops={model.missingStops}
          missingHotel={model.missingHotel}
          hotelName={hotel.displayName || hotel.name}
          dayId={focusedDay?.id ?? null}
          isEditor={isEditor}
          geocodingDayId={geocodingDayId}
          onBackfillDayCoords={onBackfillDayCoords}
        />

        {focusedDay && activeStop ? (
          <div className="map-details">
            <StopDetails day={focusedDay} stop={activeStop} showStopName />
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
