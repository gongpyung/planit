"use client";

import { monthDay, weekday } from "@/lib/format";
import { LABELS } from "@/lib/labels";
import { googleEmbedUrl, googleRouteUrl, googleSearchUrl } from "@/lib/maps";
import type { Day, Hotel, Stop } from "@/lib/types";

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
}: {
  day: Day;
  stop: Stop;
  hotel: Hotel;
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
      <h3 className="map-details__title">
        {dayDateLabel} · {stop.category}
      </h3>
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

export type MapPanelProps = {
  hotel: Hotel;
  day?: Day | null;
  stop?: Stop | null;
};

export function MapPanel({ hotel, day, stop }: MapPanelProps) {
  const hotelQuery = hotel.query || hotel.name;
  const hotelLabel = hotel.displayName || hotel.name || "지도";
  const activeQuery = stop ? stop.query || stop.name : hotelQuery;
  const activeTitle = stop ? stop.name : hotelLabel;

  return (
    <section className="map-panel" aria-label="지도">
      <div className="map-panel__inner">
        <div className="map-toolbar">
          <div>
            <h2>{activeTitle}</h2>
          </div>
          {activeQuery ? (
            <a
              className="map-open-link"
              href={googleSearchUrl(activeQuery)}
              target="_blank"
              rel="noreferrer"
            >
              {LABELS.openInGoogleMaps}
            </a>
          ) : null}
        </div>
        <div className="map-frame-wrap">
          {activeQuery ? (
            <iframe
              title={`${activeTitle} Google Maps`}
              src={googleEmbedUrl(activeQuery)}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          ) : (
            <p className="empty-state">장소를 추가하면 지도가 표시됩니다.</p>
          )}
        </div>
        <div className="map-details">
          {day && stop ? (
            <StopDetails day={day} stop={stop} hotel={hotel} />
          ) : (
            <>
              <h3 className="map-details__title">{hotelLabel}</h3>
              {hotel.address || hotel.note ? (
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
