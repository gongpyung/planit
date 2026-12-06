"use client";

import { Fragment } from "react";
import { monthDay, weekday } from "@/lib/format";
import { LABELS, TRAVEL_MODE_LABELS } from "@/lib/labels";
import { googleEmbedUrl, googleRouteUrl } from "@/lib/maps";
import { TRAVEL_MODES, type Day, type Hotel, type Stop, type TravelMode } from "@/lib/types";
import { Icon } from "./Icon";
import { StopDetails, tagClass } from "./MapPanel";

export function visitedKey(dayId: string, stopId: string): string {
  return `${dayId}:${stopId}`;
}

export type ItineraryListProps = {
  days: Day[];
  hotel: Hotel;
  activeDay: string;
  activeCategories?: Set<string> | string[];
  selectedStop: { dayId: string; stopId: string } | null;
  inlineMapStop?: { dayId: string; stopId: string } | null;
  visited: Set<string> | string[];
  flashingStopIds?: Set<string> | string[];
  isEditor?: boolean;
  onSelectStop: (dayId: string, stopId: string) => void;
  onCloseInlineMap?: () => void;
  onToggleVisited: (dayId: string, stopId: string) => void;
  onAddStop?: (dayId: string) => void;
  onEditStop?: (dayId: string, stop: Stop) => void;
  onChangeTravelMode?: (dayId: string, travelMode: TravelMode) => void;
  onDeleteDay?: (dayId: string) => void;
};

export function ItineraryList({
  days,
  hotel,
  activeDay,
  activeCategories = [],
  selectedStop,
  inlineMapStop = null,
  visited,
  flashingStopIds,
  isEditor = false,
  onSelectStop,
  onCloseInlineMap,
  onToggleVisited,
  onAddStop,
  onEditStop,
  onChangeTravelMode,
  onDeleteDay,
}: ItineraryListProps) {
  const categorySet =
    activeCategories instanceof Set ? activeCategories : new Set(activeCategories);
  const visitedSet = visited instanceof Set ? visited : new Set(visited);
  const flashSet = flashingStopIds
    ? flashingStopIds instanceof Set
      ? flashingStopIds
      : new Set(flashingStopIds)
    : new Set<string>();

  const showAllDays = activeDay === "all";
  const filteringByCategory = showAllDays && categorySet.size > 0;
  const hotelQuery = hotel.query || hotel.name;

  return (
    <div className="day-list">
      {days.map((day, dayIndex) => {
        if (!showAllDays && day.id !== activeDay) return null;

        const visibleStops = filteringByCategory
          ? day.stops.filter((stop) => categorySet.has(stop.category))
          : day.stops;

        if (filteringByCategory && visibleStops.length === 0) return null;

        const dayWeekday = weekday(day.date);
        const dayDateLabel = dayWeekday
          ? `${monthDay(day.date)} (${dayWeekday})`
          : monthDay(day.date);
        const routeUrl = googleRouteUrl(day.stops, day.travelMode, hotelQuery);

        return (
          <article key={day.id} className="day-card" data-day-card={day.id}>
            <header className={`day-card__header${isEditor ? " has-tools" : ""}`}>
              <span className="day-number">{dayIndex + 1}</span>
              <div>
                <h3>
                  {dayDateLabel} {day.title}
                </h3>
                {day.summary ? <p className="day-meta">{day.summary}</p> : null}
              </div>

              {isEditor ? (
                <div className="day-tools">
                  {onChangeTravelMode ? (
                    <select
                      className="day-mode-select"
                      aria-label={`${dayIndex + 1}일 이동 수단`}
                      value={day.travelMode}
                      onChange={(event) =>
                        onChangeTravelMode(day.id, event.target.value as TravelMode)
                      }
                    >
                      {TRAVEL_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {TRAVEL_MODE_LABELS[mode] ?? mode}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {onAddStop ? (
                    <button
                      type="button"
                      className="day-tool-btn"
                      onClick={() => onAddStop(day.id)}
                    >
                      <Icon name="plus" size={14} />
                      장소
                    </button>
                  ) : null}
                  {onDeleteDay && days.length > 1 ? (
                    <button
                      type="button"
                      className="day-tool-btn is-danger"
                      onClick={() => onDeleteDay(day.id)}
                      aria-label={`${dayIndex + 1}일 삭제`}
                    >
                      삭제
                    </button>
                  ) : null}
                  <a
                    className="route-link"
                    href={routeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {LABELS.todayRouteLink}
                  </a>
                </div>
              ) : (
                <a
                  className="route-link"
                  href={routeUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {LABELS.todayRouteLink}
                </a>
              )}
            </header>

            <div className="stop-list">
              {visibleStops.length === 0 ? (
                <p className="empty-stops">
                  {isEditor
                    ? "등록된 장소가 없습니다. '+ 장소' 버튼이나 AI 채팅으로 추가해 보세요."
                    : "등록된 일정이 없습니다."}
                </p>
              ) : (
                visibleStops.map((stop) => {
                  const isVisited = visitedSet.has(visitedKey(day.id, stop.id));
                  const isActive =
                    selectedStop?.dayId === day.id && selectedStop?.stopId === stop.id;
                  const isInlineOpen =
                    inlineMapStop?.dayId === day.id && inlineMapStop?.stopId === stop.id;
                  const isFlashing = flashSet.has(stop.id);

                  return (
                    <Fragment key={stop.id}>
                      <div
                        id={`stop-${stop.id}`}
                        className={`stop-row${isVisited ? " is-visited" : ""}${
                          isFlashing ? " is-flash" : ""
                        }`}
                        data-day={day.id}
                        data-stop={stop.id}
                      >
                        <button
                          type="button"
                          className={`stop-card${isActive ? " is-active" : ""}`}
                          aria-label={stop.time ? `${stop.time} ${stop.name}` : stop.name}
                          onClick={() => onSelectStop(day.id, stop.id)}
                        >
                          <span className="stop-time">{stop.time}</span>
                          <span className="stop-body">
                            <span className="stop-title-row">
                              <strong className="stop-name">{stop.name}</strong>
                              {stop.category ? (
                                <span className="stop-category">{stop.category}</span>
                              ) : null}
                            </span>
                            {stop.note ? <span className="stop-note">{stop.note}</span> : null}
                            {stop.tags.length > 0 ? (
                              <span className="tag-row">
                                {stop.tags.map((tag, idx) => (
                                  <span key={`${tag}-${idx}`} className={tagClass(tag, stop)}>
                                    {tag}
                                  </span>
                                ))}
                              </span>
                            ) : null}
                          </span>
                        </button>

                        <div className="stop-side">
                          {isEditor && onEditStop ? (
                            <button
                              type="button"
                              className="stop-edit-btn"
                              aria-label={`${stop.name} 수정`}
                              title="장소 수정"
                              onClick={() => onEditStop(day.id, stop)}
                            >
                              <Icon name="edit" size={16} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="stop-check"
                            aria-label={`${stop.name} 방문 체크`}
                            aria-pressed={isVisited}
                            onClick={() => onToggleVisited(day.id, stop.id)}
                          >
                            <span aria-hidden="true">✓</span>
                          </button>
                        </div>
                      </div>

                      {isInlineOpen ? (
                        <div
                          className="inline-map"
                          data-day={day.id}
                          data-stop={stop.id}
                        >
                          <div className="inline-map__toolbar">
                            <div>
                              <p className="eyebrow">{LABELS.mapEyebrow}</p>
                              <h4>{stop.name}</h4>
                            </div>
                            <button
                              type="button"
                              className="inline-map__close"
                              aria-label={`${stop.name} 인라인 지도 닫기`}
                              onClick={() => onCloseInlineMap?.()}
                            >
                              {LABELS.inlineMapClose}
                            </button>
                          </div>
                          <div className="inline-map__frame">
                            <iframe
                              title={`${stop.name} Google Maps`}
                              src={googleEmbedUrl(stop.query || stop.name)}
                              loading="lazy"
                              referrerPolicy="no-referrer-when-downgrade"
                              allowFullScreen
                            />
                          </div>
                          <div className="inline-map__details">
                            <StopDetails day={day} stop={stop} hotel={hotel} />
                          </div>
                        </div>
                      ) : null}
                    </Fragment>
                  );
                })
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
