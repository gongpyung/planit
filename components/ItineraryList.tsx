"use client";

import { Fragment, useState } from "react";
import { DropdownMenu } from "radix-ui";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { StopSortList } from "./StopSortList";
import {
  buildDayRouteModel,
  formatRouteDistance,
  hasCoords,
  type DayRouteModel,
} from "@/lib/dayRoute";
import { monthDay, weekday } from "@/lib/format";
import { LABELS, TRAVEL_MODE_LABELS } from "@/lib/labels";
import { googleEmbedUrl, googleRouteUrl } from "@/lib/maps";
import { TRAVEL_MODES, type Day, type Hotel, type Stop, type TravelMode } from "@/lib/types";
import { DayRouteMapCanvas } from "./DayRouteMapCanvas";
import { Icon, type IconName } from "./Icon";
import { MissingCoordsBanner, StopDetails, tagClass } from "./MapPanel";

const TRAVEL_MODE_ICONS: Record<TravelMode, IconName> = {
  walking: "footprints",
  transit: "train",
  driving: "car",
};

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
  geocodingDayId?: string | null;
  onReorderStop?: (dayId: string, stopId: string, toIndex: number) => void;
  reorderDisabled?: boolean;
  onSelectStop: (dayId: string, stopId: string) => void;
  onCloseInlineMap?: () => void;
  onToggleVisited: (dayId: string, stopId: string) => void;
  onAddStop?: (dayId: string) => void;
  onEditStop?: (dayId: string, stop: Stop) => void;
  onChangeTravelMode?: (dayId: string, travelMode: TravelMode) => void;
  onDeleteDay?: (dayId: string) => void;
  onBackfillDayCoords?: (dayId: string) => void;
  onExpandDayRoute?: (dayId: string) => void;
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
  geocodingDayId = null,
  onReorderStop,
  reorderDisabled = false,
  onSelectStop,
  onCloseInlineMap,
  onToggleVisited,
  onAddStop,
  onEditStop,
  onChangeTravelMode,
  onDeleteDay,
  onBackfillDayCoords,
  onExpandDayRoute,
}: ItineraryListProps) {
  const [openRouteDayIds, setOpenRouteDayIds] = useState<Record<string, boolean>>({});
  const [inlineFitTrigger, setInlineFitTrigger] = useState(0);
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
        const isDayRouteOpen = Boolean(openRouteDayIds[day.id]);
        const daySelectedStopId =
          selectedStop?.dayId === day.id
            ? selectedStop.stopId
            : inlineMapStop?.dayId === day.id
              ? inlineMapStop.stopId
              : null;
        const dayRouteModel = buildDayRouteModel({
          day,
          hotel,
          selectedStopId: daySelectedStopId,
          visited: visitedSet,
          activeCategories: categorySet,
        });
        const stopOrderMap = new Map(day.stops.map((stop, idx) => [stop.id, idx + 1]));
        const toggleDayRoute = () =>
          setOpenRouteDayIds((prev) => ({ ...prev, [day.id]: !prev[day.id] }));

        const sortable = isEditor && !!onReorderStop;
        const Row = sortable ? SortableStopRow : StopRow;
        const rowProps = (stop: Stop): StopRowProps => ({
          dayId: day.id,
          stop,
          order: stopOrderMap.get(stop.id) ?? 1,
          filtered: filteringByCategory,
          disabled: reorderDisabled,
          isVisited: visitedSet.has(visitedKey(day.id, stop.id)),
          isActive: selectedStop?.dayId === day.id && selectedStop.stopId === stop.id,
          isFlashing: flashSet.has(stop.id),
          onSelectStop,
          onToggleVisited,
          onEditStop: isEditor ? onEditStop : undefined,
        });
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
                  {onChangeTravelMode ? (
                    <DropdownMenu.Root modal={false}>
                      <DropdownMenu.Trigger asChild>
                        <button
                          type="button"
                          className="day-tool-btn day-mode-trigger"
                          aria-label={`${dayIndex + 1}일 이동 수단: ${TRAVEL_MODE_LABELS[day.travelMode] ?? day.travelMode}`}
                          title="오늘 경로 이동 수단"
                        >
                          <Icon
                            name={TRAVEL_MODE_ICONS[day.travelMode] ?? "route"}
                            size={14}
                            className="day-mode-trigger__icon"
                          />
                          <span className="day-mode-trigger__label">
                            {TRAVEL_MODE_LABELS[day.travelMode] ?? day.travelMode}
                          </span>
                          <Icon name="chevronDown" size={14} className="day-mode-trigger__chevron" />
                        </button>
                      </DropdownMenu.Trigger>

                      <DropdownMenu.Portal>
                        <DropdownMenu.Content
                          className="utility-more__menu day-mode-menu"
                          align="start"
                          sideOffset={6}
                          collisionPadding={12}
                          aria-label={`${dayIndex + 1}일 이동 수단 선택`}
                        >
                          <DropdownMenu.RadioGroup
                            value={day.travelMode}
                            onValueChange={(value) => {
                              if (value !== day.travelMode) {
                                onChangeTravelMode(day.id, value as TravelMode);
                              }
                            }}
                          >
                            {TRAVEL_MODES.map((mode) => (
                              <DropdownMenu.RadioItem
                                key={mode}
                                value={mode}
                                className={`utility-more__item day-mode-menu__item${day.travelMode === mode ? " is-selected" : ""}`}
                              >
                                <Icon name={TRAVEL_MODE_ICONS[mode]} size={15} />
                                <span>{TRAVEL_MODE_LABELS[mode] ?? mode}</span>
                                <DropdownMenu.ItemIndicator className="day-mode-menu__check">
                                  <Icon name="check" size={14} />
                                </DropdownMenu.ItemIndicator>
                              </DropdownMenu.RadioItem>
                            ))}
                          </DropdownMenu.RadioGroup>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  ) : null}
                  <a
                    className="route-link"
                    href={routeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {LABELS.todayRouteLink}
                  </a>
                  <DayRouteToggleButton isOpen={isDayRouteOpen} onToggle={toggleDayRoute} />
                </div>
              ) : (
                <div className="day-header-links">
                  <a
                    className="route-link"
                    href={routeUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {LABELS.todayRouteLink}
                  </a>
                  <DayRouteToggleButton isOpen={isDayRouteOpen} onToggle={toggleDayRoute} />
                </div>
              )}
            </header>

            {isDayRouteOpen ? (
              <DayRouteInlinePanel
                day={day}
                dayIndex={dayIndex}
                model={dayRouteModel}
                hotelName={hotel.displayName || hotel.name}
                selectedStopId={daySelectedStopId}
                fitTrigger={inlineFitTrigger}
                isEditor={isEditor}
                geocodingDayId={geocodingDayId}
                onFitRoute={() => setInlineFitTrigger((c) => c + 1)}
                onSelectStop={onSelectStop}
                onClose={() => setOpenRouteDayIds((prev) => ({ ...prev, [day.id]: false }))}
                onBackfillDayCoords={onBackfillDayCoords}
                onExpandDayRoute={onExpandDayRoute}
              />
            ) : null}

            <StopSortList
              stops={day.stops}
              enabled={sortable}
              onDragStart={() => onCloseInlineMap?.()}
              onReorderStop={(stopId, index) => {
                if (!filteringByCategory && !reorderDisabled) onReorderStop?.(day.id, stopId, index);
              }}
              renderOverlay={(stop) => <StopRow {...rowProps(stop)} overlay />}
            >
              {visibleStops.length === 0 ? (
                <p className="empty-stops">
                  {isEditor
                    ? "등록된 장소가 없습니다. '+ 장소' 버튼이나 AI 채팅으로 추가해 보세요."
                    : "등록된 일정이 없습니다."}
                </p>
              ) : (
                visibleStops.map((stop) => {
                  const isInlineOpen =
                    inlineMapStop?.dayId === day.id && inlineMapStop?.stopId === stop.id;

                  return (
                    <Fragment key={stop.id}>
                      <Row {...rowProps(stop)} />

                      {isInlineOpen ? (
                        <div
                          className="inline-map"
                          data-day={day.id}
                          data-stop={stop.id}
                        >
                          <div className="inline-map__toolbar">
                            <div>
                              <h4>{stop.name}</h4>
                            </div>
                            <div className="inline-map__actions">
                              {dayRouteModel.fitPoints.length > 0 && onExpandDayRoute ? (
                                <button
                                  type="button"
                                  className="route-map__btn"
                                  onClick={() => onExpandDayRoute(day.id)}
                                >
                                  <Icon name="maximize" size={14} />
                                  전체 루트 크게 보기
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="inline-map__close"
                                aria-label={`${stop.name} 인라인 지도 닫기`}
                                onClick={() => onCloseInlineMap?.()}
                              >
                                {LABELS.inlineMapClose}
                              </button>
                            </div>
                          </div>
                          <div className="inline-map__frame">
                            {dayRouteModel.fitPoints.length > 0 ? (
                              <DayRouteMapCanvas
                                model={dayRouteModel}
                                selectedStopId={daySelectedStopId}
                                focusStopId={hasCoords(stop) ? stop.id : undefined}
                                variant="inline-stop"
                                onSelectStop={onSelectStop}
                              />
                            ) : (
                              <iframe
                                title={`${stop.name} Google Maps`}
                                src={googleEmbedUrl(stop.query || stop.name)}
                                loading="lazy"
                                referrerPolicy="no-referrer-when-downgrade"
                                allowFullScreen
                              />
                            )}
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
            </StopSortList>
          </article>
        );
      })}
    </div>
  );
}

function DayRouteToggleButton({
  isOpen,
  onToggle,
}: {
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={`day-tool-btn day-route-toggle${isOpen ? " is-active" : ""}`}
      aria-expanded={isOpen}
      onClick={onToggle}
    >
      <Icon name="map" size={14} />
      {LABELS.dayRouteMap}
    </button>
  );
}

/** Expandable mobile inline Day route overview rendered at the top of a Day card. */
export function DayRouteInlinePanel({
  day,
  dayIndex,
  model,
  hotelName,
  selectedStopId,
  fitTrigger,
  isEditor,
  geocodingDayId,
  onFitRoute,
  onSelectStop,
  onClose,
  onBackfillDayCoords,
  onExpandDayRoute,
}: {
  day: Day;
  dayIndex: number;
  model: DayRouteModel;
  hotelName?: string;
  selectedStopId: string | null;
  fitTrigger: number;
  isEditor: boolean;
  geocodingDayId: string | null;
  onFitRoute: () => void;
  onSelectStop: (dayId: string, stopId: string) => void;
  onClose: () => void;
  onBackfillDayCoords?: (dayId: string) => void;
  onExpandDayRoute?: (dayId: string) => void;
}) {
  return (
    <div className="day-route-inline">
      <div className="day-route-inline__bar">
        <span className="day-route-inline__meta">
          표시 {model.pins.length}/{day.stops.length}곳
          {model.totalDistanceMeters > 0
            ? ` · 직선 ${formatRouteDistance(model.totalDistanceMeters)}`
            : ""}
        </span>
        <div className="route-map__controls">
          {model.fitPoints.length > 0 ? (
            <button
              type="button"
              className="route-map__btn"
              onClick={onFitRoute}
            >
              <Icon name="locateFixed" size={14} />
              {LABELS.fitRoute}
            </button>
          ) : null}
          {onExpandDayRoute ? (
            <button
              type="button"
              className="route-map__btn"
              onClick={() => onExpandDayRoute(day.id)}
            >
              <Icon name="maximize" size={14} />
              {LABELS.expandMap}
            </button>
          ) : null}
          <button
            type="button"
            className="inline-map__close"
            aria-label={`${dayIndex + 1}일 루트 지도 닫기`}
            onClick={onClose}
          >
            {LABELS.inlineMapClose}
          </button>
        </div>
      </div>
      {model.fitPoints.length > 0 ? (
        <DayRouteMapCanvas
          model={model}
          selectedStopId={selectedStopId}
          fitTrigger={fitTrigger}
          variant="inline-day"
          onSelectStop={onSelectStop}
        />
      ) : (
        <p className="empty-stops">좌표가 등록된 장소가 없습니다.</p>
      )}
      <MissingCoordsBanner
        missingStops={model.missingStops}
        missingHotel={model.missingHotel}
        hotelName={hotelName}
        dayId={day.id}
        isEditor={isEditor}
        geocodingDayId={geocodingDayId}
        onBackfillDayCoords={onBackfillDayCoords}
      />
    </div>
  );
}

type StopRowProps = Pick<ItineraryListProps, "onSelectStop" | "onToggleVisited" | "onEditStop"> & {
  dayId: string;
  stop: Stop;
  order: number;
  isActive: boolean;
  isFlashing: boolean;
  isVisited: boolean;
  filtered: boolean;
  disabled: boolean;
};

function SortableStopRow(props: StopRowProps) {
  const sortable = useSortable({
    id: props.stop.id,
    disabled: props.disabled || props.filtered,
    transition: { duration: 160, easing: "ease" },
  });
  return <StopRow {...props} sortable={sortable} />;
}

function StopRow({
  dayId, stop, order, isActive, isFlashing, isVisited, filtered, disabled,
  onSelectStop, onToggleVisited, onEditStop, sortable, overlay = false,
}: StopRowProps & { sortable?: ReturnType<typeof useSortable>; overlay?: boolean }) {
  const listeners = sortable?.listeners;
  const pointerListeners = listeners && {
    onMouseDown: (event: React.MouseEvent) => {
      if (!window.matchMedia("print").matches) listeners.onMouseDown?.(event);
    },
    onTouchStart: (event: React.TouchEvent) => {
      if (!window.matchMedia("print").matches) listeners.onTouchStart?.(event);
    },
  };
  const classes = [
    "stop-row", (sortable || overlay) && "has-drag-handle", sortable?.isDragging && "is-drag-slot",
    isVisited && "is-visited", isFlashing && "is-flash",
  ];
  return (
    <div
      id={overlay ? undefined : `stop-${stop.id}`}
      ref={sortable?.setNodeRef}
      inert={overlay || undefined}
      aria-hidden={overlay || undefined}
      style={sortable ? {
        transform: CSS.Transform.toString(sortable.transform),
        transition: sortable.transition,
      } : undefined}
      className={classes.filter(Boolean).join(" ")}
      data-day={overlay ? undefined : dayId}
      data-stop={overlay ? undefined : stop.id}
    >
      {sortable || overlay ? (
        <button
          type="button"
          className="stop-drag-handle"
          {...sortable?.attributes}
          {...pointerListeners}
          onKeyDown={listeners ? (event) => listeners.onKeyDown?.(event) : undefined}
          ref={sortable?.setActivatorNodeRef}
          disabled={filtered}
          aria-disabled={disabled || filtered}
          aria-label={`${stop.name} 순서 이동`}
        >
          <Icon name="grip" size={16} />
        </button>
      ) : null}
      <button
        {...pointerListeners}
        type="button"
        className={`stop-card${isActive ? " is-active" : ""}`}
        aria-label={stop.time ? `${stop.time} ${stop.name}` : stop.name}
        onClick={() => onSelectStop(dayId, stop.id)}
      >
        <span className="stop-time">{stop.time}</span>
        <span className="stop-body">
          <span className="stop-title-row">
            <span className="stop-title-lead">
              <span className="stop-order-badge" aria-hidden="true">
                {order}
              </span>
              <strong className="stop-name">{stop.name}</strong>
            </span>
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
        {onEditStop ? (
          <button
            type="button"
            className="stop-edit-btn"
            aria-label={`${stop.name} 수정`}
            title="장소 수정"
            onClick={() => onEditStop(dayId, stop)}
          >
            <Icon name="edit" size={16} />
          </button>
        ) : null}
        <button
          type="button"
          className="stop-check"
          aria-label={`${stop.name} 방문 체크`}
          aria-pressed={isVisited}
          onClick={() => onToggleVisited(dayId, stop.id)}
        >
          <Icon name="check" size={16} />
        </button>
      </div>
    </div>
  );
}
