"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { safeHeroUrl } from "@/lib/format";
import { TIP_TONES, type TipTone, type TripTip } from "@/lib/types";
import { Icon } from "./Icon";

export type TipsViewProps = {
  tips: TripTip[];
  isEditor: boolean;
  onAddTip?: () => void;
  onEditTip?: (tip: TripTip) => void;
};

function resolveTone(tone?: TipTone): TipTone {
  return tone && TIP_TONES.includes(tone) ? tone : "neutral";
}

/** Travel tips tab with category filter chips and 2-column semantic tip cards. */
export function TipsView({
  tips,
  isEditor,
  onAddTip,
  onEditTip,
}: TipsViewProps) {
  const headingId = useId();
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const tip of tips) {
      const cat = tip.category.trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        list.push(cat);
      }
    }
    return list;
  }, [tips]);

  useEffect(() => {
    if (selectedCategory && !categories.includes(selectedCategory)) {
      setSelectedCategory(null);
    }
  }, [selectedCategory, categories]);

  const activeCategory =
    selectedCategory && categories.includes(selectedCategory)
      ? selectedCategory
      : null;

  const visibleTips = useMemo(() => {
    if (!activeCategory) return tips;
    return tips.filter((tip) => tip.category.trim() === activeCategory);
  }, [tips, activeCategory]);

  return (
    <main className="tab-stage" aria-label="여행 팁">
      <section className="tab-section" aria-labelledby={headingId}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">Travel Tips</p>
            <h2 id={headingId}>여행 팁</h2>
          </div>
          {isEditor && onAddTip ? (
            <div className="section-heading__actions">
              <button type="button" className="tool-button" onClick={onAddTip}>
                <Icon name="plus" size={14} />
                팁 추가
              </button>
            </div>
          ) : null}
        </div>

        {tips.length === 0 ? (
          <div className="tab-empty">
            <p>등록된 여행 팁이 없습니다.</p>
            {isEditor && onAddTip ? (
              <button type="button" className="tool-button" onClick={onAddTip}>
                <Icon name="plus" size={14} />
                팁 추가
              </button>
            ) : null}
          </div>
        ) : (
          <>
            {categories.length > 0 ? (
              <div className="tips-filter" role="group" aria-label="팁 카테고리 필터">
                <button
                  type="button"
                  className={`tips-filter__chip${activeCategory === null ? " is-active" : ""}`}
                  aria-pressed={activeCategory === null}
                  onClick={() => setSelectedCategory(null)}
                >
                  전체
                </button>
                {categories.map((category) => {
                  const isActive = activeCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      className={`tips-filter__chip${isActive ? " is-active" : ""}`}
                      aria-pressed={isActive}
                      onClick={() => setSelectedCategory(category)}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            ) : null}

            <div className="tips-grid">
              {visibleTips.map((tip) => {
                const tone = resolveTone(tip.tone);
                const safeLink = safeHeroUrl(tip.linkUrl);
                const bullets = tip.bullets ?? [];

                return (
                  <article key={tip.id} className="tip-card">
                    <div className="tip-card__header">
                      <div className="tip-card__badges">
                        {tip.category ? (
                          <span className="tip-card__category">{tip.category}</span>
                        ) : null}
                        {tip.badge ? (
                          <span className={`tip-badge is-${tone}`}>{tip.badge}</span>
                        ) : null}
                      </div>
                      {isEditor && onEditTip ? (
                        <button
                          type="button"
                          className="card-edit-btn"
                          onClick={() => onEditTip(tip)}
                          aria-label={`${tip.title} 수정`}
                        >
                          <Icon name="edit" size={14} />
                          <span>수정</span>
                        </button>
                      ) : null}
                    </div>

                    <h3 className="tip-card__title">{tip.title}</h3>

                    {tip.location ? (
                      <span className="tip-card__location">
                        <Icon name="mapPin" size={14} />
                        <span>{tip.location}</span>
                      </span>
                    ) : null}

                    {bullets.length > 0 ? (
                      <ul className="tip-card__bullets">
                        {bullets.map((bullet, idx) => (
                          <li key={`${idx}-${bullet.slice(0, 16)}`}>{bullet}</li>
                        ))}
                      </ul>
                    ) : null}

                    {safeLink ? (
                      <div className="tip-card__footer">
                        <a
                          className="btn place-link"
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Icon name="externalLink" size={14} />
                          <span>{tip.linkLabel || "자세히 보기"}</span>
                        </a>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </>
        )}
      </section>
    </main>
  );
}
