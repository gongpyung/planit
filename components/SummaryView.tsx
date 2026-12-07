"use client";

import { useId } from "react";
import { isIsoDate, monthDay, safeHeroUrl, weekday } from "@/lib/format";
import { LABELS } from "@/lib/labels";
import { googleSearchUrl } from "@/lib/maps";
import type { FlightLeg, TransportInfo, Trip, TripTab } from "@/lib/types";
import { Icon } from "./Icon";

export type SummaryViewProps = {
  trip: Trip;
  isEditor: boolean;
  checklistDone: number;
  checklistTotal: number;
  onAddFlight?: () => void;
  onEditFlight?: (flight: FlightLeg) => void;
  onEditHotel?: () => void;
  onAddTransport?: () => void;
  onEditTransport?: (transport: TransportInfo) => void;
  onGoTab: (tab: TripTab) => void;
};

function formatFlightDate(date: string): string {
  const clean = date.trim();
  if (!clean) return "";
  if (!isIsoDate(clean)) return clean;
  const day = weekday(clean);
  return day ? `${monthDay(clean)} (${day})` : monthDay(clean);
}

function isReturnFlight(flight: FlightLeg, index: number, total: number): boolean {
  const label = flight.label || "";
  if (/오는|귀국|복귀|return|inbound/i.test(label)) return true;
  if (index === 1 && total === 2 && !/가는|출국|outbound/i.test(label)) return true;
  return false;
}

/** Trip overview tab rendering flights, hotel stay, transport info, and quick jumps. */
export function SummaryView({
  trip,
  isEditor,
  checklistDone,
  checklistTotal,
  onAddFlight,
  onEditFlight,
  onEditHotel,
  onAddTransport,
  onEditTransport,
  onGoTab,
}: SummaryViewProps) {
  const flightsHeadingId = useId();
  const stayHeadingId = useId();
  const transportHeadingId = useId();

  const flights = trip.flights ?? [];
  const transports = trip.transports ?? [];
  const totalStops = trip.days.reduce((sum, day) => sum + day.stops.length, 0);

  const hotelTitle = trip.hotel.displayName || trip.hotel.name || "숙소 미정";
  const hotelSubname =
    trip.hotel.displayName &&
    trip.hotel.name &&
    trip.hotel.displayName !== trip.hotel.name
      ? trip.hotel.name
      : "";
  const hotelQuery = trip.hotel.query || trip.hotel.name || trip.hotel.displayName;

  return (
    <main className="tab-stage" aria-label="여행 요약">
      <section className="tab-section" aria-labelledby={flightsHeadingId}>
        <div className="section-heading">
          <div>
            <h2 id={flightsHeadingId}>항공편</h2>
          </div>
          {isEditor && onAddFlight ? (
            <div className="section-heading__actions">
              <button type="button" className="tool-button" onClick={onAddFlight}>
                <Icon name="plus" size={14} />
                항공편 추가
              </button>
            </div>
          ) : null}
        </div>

        {flights.length === 0 ? (
          <div className="tab-empty">
            <p>등록된 항공편이 없습니다.</p>
            {isEditor && onAddFlight ? (
              <button type="button" className="tool-button" onClick={onAddFlight}>
                <Icon name="plus" size={14} />
                항공편 추가
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flight-grid">
            {flights.map((flight, index) => {
              const dateLabel = formatFlightDate(flight.date);
              const isReturn = isReturnFlight(flight, index, flights.length);
              return (
                <article
                  key={flight.id}
                  className={`flight-card${isReturn ? " is-return" : ""}`}
                >
                  <div className="flight-card__header">
                    <div className="flight-card__meta">
                      <span className="flight-card__label">
                        <Icon name="plane" size={14} />
                        {flight.label || "항공편"}
                      </span>
                      {flight.airline ? (
                        <span className="flight-card__airline">{flight.airline}</span>
                      ) : null}
                      {flight.flightNumber ? (
                        <span className="flight-card__code">{flight.flightNumber}</span>
                      ) : null}
                      {dateLabel ? (
                        <span className="flight-card__date">{dateLabel}</span>
                      ) : null}
                    </div>
                    {isEditor && onEditFlight ? (
                      <button
                        type="button"
                        className="card-edit-btn"
                        onClick={() => onEditFlight(flight)}
                        aria-label={`${flight.label || flight.flightNumber || "항공편"} 수정`}
                      >
                        <Icon name="edit" size={14} />
                        <span>수정</span>
                      </button>
                    ) : null}
                  </div>

                  <div className="flight-route">
                    <div className="flight-route__leg">
                      <span className="flight-route__time">
                        {flight.departTime || "--:--"}
                      </span>
                      <span className="flight-route__airport">
                        {flight.from || "출발"}
                      </span>
                    </div>

                    <div className="flight-route__mid">
                      <span className="flight-route__line" aria-hidden="true">
                        <span className="flight-route__track" />
                        <Icon name="plane" size={14} />
                        <span className="flight-route__track" />
                      </span>
                      {flight.duration ? (
                        <span className="flight-route__duration">{flight.duration}</span>
                      ) : null}
                    </div>

                    <div className="flight-route__leg is-arrival">
                      <span className="flight-route__time">
                        {flight.arriveTime || "--:--"}
                      </span>
                      <span className="flight-route__airport">
                        {flight.to || "도착"}
                      </span>
                    </div>
                  </div>

                  {flight.terminal || flight.note ? (
                    <div className="flight-card__details">
                      {flight.terminal ? (
                        <span className="flight-card__terminal">{flight.terminal}</span>
                      ) : null}
                      {flight.note ? (
                        <p className="flight-card__note">{flight.note}</p>
                      ) : null}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="tab-section" aria-labelledby={stayHeadingId}>
        <div className="section-heading">
          <div>
            <h2 id={stayHeadingId}>숙소</h2>
          </div>
        </div>

        <article className="hotel-summary-card">
          <div className="hotel-summary-card__body">
            <div className="hotel-summary-card__title-row">
              <span className="hotel-summary-card__icon" aria-hidden="true">
                <Icon name="bed" size={16} />
              </span>
              <h3 className="hotel-summary-card__name">{hotelTitle}</h3>
              {hotelSubname ? (
                <span className="hotel-summary-card__subname">{hotelSubname}</span>
              ) : null}
            </div>
            {trip.hotel.address ? (
              <p className="hotel-summary-card__address">{trip.hotel.address}</p>
            ) : null}
            {trip.hotel.note ? (
              <p className="hotel-summary-card__note">{trip.hotel.note}</p>
            ) : null}
          </div>

          <div className="hotel-summary-card__actions">
            {hotelQuery ? (
              <a
                className="btn place-link"
                href={googleSearchUrl(hotelQuery)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="externalLink" size={14} />
                <span>{LABELS.openInGoogleMaps}</span>
              </a>
            ) : null}
            {isEditor && onEditHotel ? (
              <button
                type="button"
                className="card-edit-btn"
                onClick={onEditHotel}
                aria-label="숙소 정보 수정"
              >
                <Icon name="edit" size={14} />
                <span>수정</span>
              </button>
            ) : null}
          </div>
        </article>
      </section>

      <section className="tab-section" aria-labelledby={transportHeadingId}>
        <div className="section-heading">
          <div>
            <h2 id={transportHeadingId}>공항 → 시내 이동 및 핵심 정보</h2>
          </div>
          {isEditor && onAddTransport ? (
            <div className="section-heading__actions">
              <button type="button" className="tool-button" onClick={onAddTransport}>
                <Icon name="plus" size={14} />
                정보 추가
              </button>
            </div>
          ) : null}
        </div>

        {transports.length === 0 ? (
          <div className="tab-empty">
            <p>등록된 공항 이동 · 핵심 정보가 없습니다.</p>
            {isEditor && onAddTransport ? (
              <button type="button" className="tool-button" onClick={onAddTransport}>
                <Icon name="plus" size={14} />
                정보 추가
              </button>
            ) : null}
          </div>
        ) : (
          <div className="transport-list">
            {transports.map((transport) => {
              const safeLink = safeHeroUrl(transport.linkUrl);
              const tags = transport.tags ?? [];
              const details = transport.details ?? [];
              return (
                <article key={transport.id} className="transport-card">
                  <div className="transport-card__header">
                    <div className="transport-card__title-wrap">
                      <div className="transport-card__title-row">
                        <Icon name="train" size={16} className="transport-card__icon" />
                        <h3 className="transport-card__title">{transport.title}</h3>
                        {transport.badge ? (
                          <span className="transport-card__badge">{transport.badge}</span>
                        ) : null}
                      </div>
                      {transport.subtitle ? (
                        <p className="transport-card__subtitle">{transport.subtitle}</p>
                      ) : null}
                    </div>
                    {isEditor && onEditTransport ? (
                      <button
                        type="button"
                        className="card-edit-btn"
                        onClick={() => onEditTransport(transport)}
                        aria-label={`${transport.title} 수정`}
                      >
                        <Icon name="edit" size={14} />
                        <span>수정</span>
                      </button>
                    ) : null}
                  </div>

                  {tags.length > 0 ? (
                    <div className="transport-card__tags">
                      {tags.map((tag, idx) => (
                        <span key={`${tag}-${idx}`} className="transport-card__tag">
                          {tag}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {details.length > 0 ? (
                    <ul className="transport-card__details">
                      {details.map((detail, idx) => (
                        <li key={`${idx}-${detail.slice(0, 16)}`}>{detail}</li>
                      ))}
                    </ul>
                  ) : null}

                  {safeLink ? (
                    <div className="transport-card__footer">
                      <a
                        className="btn place-link"
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Icon name="externalLink" size={14} />
                        <span>{transport.linkLabel || "자세히 보기"}</span>
                      </a>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="tab-section" aria-label="빠른 바로가기">
        <div className="tab-quick-links">
          <button
            type="button"
            className="tab-quick-link"
            onClick={() => onGoTab("itinerary")}
          >
            <span className="tab-quick-link__lead">
              <span className="tab-quick-link__icon is-itinerary" aria-hidden="true">
                <Icon name="calendar" size={16} />
              </span>
              <span className="tab-quick-link__text">
                <span className="tab-quick-link__title">일정표 보기</span>
                <span className="tab-quick-link__meta">
                  {`${trip.days.length}일 · ${totalStops}개 장소`}
                </span>
              </span>
            </span>
            <span className="tab-quick-link__arrow" aria-hidden="true">
              →
            </span>
          </button>

          <button
            type="button"
            className="tab-quick-link"
            onClick={() => onGoTab("checklist")}
          >
            <span className="tab-quick-link__lead">
              <span className="tab-quick-link__icon is-checklist" aria-hidden="true">
                <Icon name="clipboardCheck" size={16} />
              </span>
              <span className="tab-quick-link__text">
                <span className="tab-quick-link__title">출발 전 체크리스트</span>
                <span className="tab-quick-link__meta">
                  {`${checklistDone}/${checklistTotal} 완료`}
                </span>
              </span>
            </span>
            <span className="tab-quick-link__arrow" aria-hidden="true">
              →
            </span>
          </button>
        </div>
      </section>
    </main>
  );
}
