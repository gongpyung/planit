export type PageSkeletonProps = {
  label: string;
  showUtilityBar?: boolean;
};

export function PageSkeleton({ label, showUtilityBar = true }: PageSkeletonProps) {
  return (
    <div
      className="app-shell page-skeleton"
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      {showUtilityBar ? (
        <div className="utility-bar" aria-hidden="true">
          <div className="utility-bar__inner">
            <div className="utility-bar__left">
              <div className="utility-bar__trips">
                <span className="skeleton skeleton--utility-pill" style={{ width: 120 }} />
                <span className="skeleton skeleton--utility-pill" style={{ width: 108 }} />
              </div>
            </div>
            <div className="utility-bar__right">
              <span className="skeleton skeleton--utility-pill" style={{ width: 88 }} />
              <span className="skeleton skeleton--utility-pill" style={{ width: 72 }} />
            </div>
          </div>
        </div>
      ) : null}

      <header className="trip-header" aria-hidden="true">
        <div className="trip-header__content">
          <div className="trip-overview">
            <div className="skeleton skeleton--eyebrow" />
            <div className="skeleton skeleton--title" />
            <div className="skeleton skeleton--hotel" />
            <div className="skeleton skeleton--summary-pill" />
          </div>
          <div className="hero-photo">
            <div className="skeleton skeleton--hero-media" />
          </div>
        </div>
      </header>

      <div className="trip-tabs" aria-hidden="true">
        <div className="trip-tabs__inner trip-tabs__skeleton">
          <span className="skeleton skeleton--tab" style={{ width: 64 }} />
          <span className="skeleton skeleton--tab" style={{ width: 64 }} />
          <span className="skeleton skeleton--tab" style={{ width: 56 }} />
          <span className="skeleton skeleton--tab" style={{ width: 96 }} />
        </div>
      </div>

      <div className="planner" aria-hidden="true">
        <div className="day-nav">
          {[0, 1, 2, 3, 4].map((index) => (
            <span key={index} className="skeleton skeleton--day-btn" />
          ))}
        </div>

        <section className="itinerary">
          <div className="section-heading">
            <div className="skeleton-stack">
              <span className="skeleton skeleton--line" style={{ width: 84, height: 12 }} />
              <span className="skeleton skeleton--line" style={{ width: 132, height: 24 }} />
            </div>
          </div>

          <div className="category-filter">
            {[0, 1, 2, 3].map((index) => (
              <span key={index} className="skeleton skeleton--chip" />
            ))}
          </div>

          <div className="day-list">
            {[0, 1].map((dayIdx) => (
              <article key={dayIdx} className="day-card">
                <div className="day-card__header">
                  <span className="skeleton skeleton--day-circle" />
                  <div className="skeleton-stack">
                    <span className="skeleton skeleton--line" style={{ width: 180, height: 18 }} />
                    <span className="skeleton skeleton--line" style={{ width: 120, height: 13 }} />
                  </div>
                </div>
                <div className="stop-list">
                  {[
                    { title: "64%", note: "84%" },
                    { title: "56%", note: "76%" },
                    { title: "70%", note: "88%" },
                  ].map((widths, stopIdx) => (
                    <div key={stopIdx} className="stop-row">
                      <div className="stop-card stop-card--skeleton">
                        <span
                          className="skeleton skeleton--line"
                          style={{ width: 48, height: 14, marginTop: 3 }}
                        />
                        <div className="skeleton-stack">
                          <span
                            className="skeleton skeleton--line"
                            style={{ width: widths.title, height: 16 }}
                          />
                          <span
                            className="skeleton skeleton--line"
                            style={{ width: widths.note, height: 13 }}
                          />
                        </div>
                      </div>
                      <div className="stop-check">
                        <span className="skeleton skeleton--check-circle" />
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="map-panel">
          <div className="map-panel__inner">
            <div className="map-toolbar">
              <div className="skeleton-stack" style={{ flex: 1 }}>
                <span className="skeleton skeleton--line" style={{ width: 72, height: 12 }} />
                <span className="skeleton skeleton--line" style={{ width: 160, height: 22 }} />
              </div>
              <span className="skeleton skeleton--pill-cta" style={{ width: 112 }} />
            </div>
            <div className="map-frame-wrap skeleton skeleton--map-frame" />
            <div className="map-details">
              <span className="skeleton skeleton--line" style={{ width: "55%", height: 18 }} />
              <span className="skeleton skeleton--line" style={{ width: "82%", height: 14 }} />
              <div className="map-actions">
                <span className="skeleton skeleton--pill-cta" style={{ width: 120 }} />
                <span className="skeleton skeleton--pill-cta" style={{ width: 104 }} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

export function ChatSkeleton() {
  return (
    <div
      className="chat-skeleton"
      role="status"
      aria-live="polite"
      aria-label="대화 내역을 불러오는 중"
    >
      <div className="chat-skeleton__turn" aria-hidden="true">
        <span className="skeleton chat-skeleton__user" style={{ width: "58%" }} />
        <div className="chat-skeleton__assistant">
          <span className="skeleton skeleton--line" style={{ width: "92%", height: 14 }} />
          <span className="skeleton skeleton--line" style={{ width: "78%", height: 14 }} />
          <span className="skeleton skeleton--line" style={{ width: "52%", height: 14 }} />
        </div>
      </div>
      <div className="chat-skeleton__turn" aria-hidden="true">
        <span className="skeleton chat-skeleton__user" style={{ width: "44%" }} />
        <div className="chat-skeleton__assistant">
          <span className="skeleton skeleton--line" style={{ width: "86%", height: 14 }} />
          <span className="skeleton skeleton--line" style={{ width: "64%", height: 14 }} />
        </div>
      </div>
    </div>
  );
}

export function ShareListSkeleton() {
  return (
    <div
      className="share-list share-skeleton"
      role="status"
      aria-live="polite"
      aria-label="공유 링크를 불러오는 중"
    >
      {[0, 1].map((index) => (
        <div key={index} className="share-item" aria-hidden="true">
          <div className="share-item__info" style={{ flex: 1 }}>
            <span className="skeleton skeleton--line" style={{ width: 180, height: 14 }} />
            <span className="skeleton skeleton--line" style={{ width: 112, height: 12 }} />
          </div>
          <div className="share-item__actions">
            <span className="skeleton skeleton--share-btn" />
            <span className="skeleton skeleton--share-btn" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ChatHistorySkeleton() {
  return (
    <div
      className="chat-history-skeleton"
      role="status"
      aria-live="polite"
      aria-label="대화 기록을 불러오는 중"
    >
      {[0, 1, 2].map((index) => (
        <div key={index} className="chat-history-skeleton__row" aria-hidden="true">
          <span className="skeleton skeleton--line" style={{ width: index === 1 ? "64%" : "78%", height: 15 }} />
          <span className="skeleton skeleton--line" style={{ width: "42%", height: 12 }} />
        </div>
      ))}
    </div>
  );
}
