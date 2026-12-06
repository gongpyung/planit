"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import type { TripTab } from "@/lib/types";
import { Icon, type IconName } from "./Icon";

export type TripTabsProps = {
  activeTab: TripTab;
  onSelectTab: (tab: TripTab) => void;
  checklistProgress?: { done: number; total: number };
};

const TAB_ITEMS: ReadonlyArray<{
  id: TripTab;
  label: string;
  icon: IconName;
}> = [
  { id: "summary", label: "요약", icon: "layoutGrid" },
  { id: "itinerary", label: "일정", icon: "calendar" },
  { id: "tips", label: "팁", icon: "lightbulb" },
  { id: "checklist", label: "체크리스트", icon: "clipboardCheck" },
];

/** Four-tab workspace navigation bar with roving-tabindex keyboard support. */
export function TripTabs({ activeTab, onSelectTab, checklistProgress }: TripTabsProps) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const didMountRef = useRef(false);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    if (typeof window === "undefined") return;
    if (!window.matchMedia?.("(max-width: 720px)").matches) return;
    const activeIndex = TAB_ITEMS.findIndex((item) => item.id === activeTab);
    const activeEl = activeIndex >= 0 ? tabRefs.current[activeIndex] : null;
    if (!activeEl) return;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    activeEl.scrollIntoView?.({
      block: "nearest",
      inline: "center",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [activeTab]);

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % TAB_ITEMS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + TAB_ITEMS.length) % TAB_ITEMS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = TAB_ITEMS.length - 1;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    tabRefs.current[nextIndex]?.focus();
    onSelectTab(TAB_ITEMS[nextIndex].id);
  }

  return (
    <nav className="trip-tabs" aria-label="여행 보기 탭">
      <div className="trip-tabs__inner" role="tablist" aria-label="여행 섹션">
        {TAB_ITEMS.map((tab, index) => {
          const isActive = activeTab === tab.id;
          const showChecklistCount =
            tab.id === "checklist" && checklistProgress && checklistProgress.total > 0;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={`trip-tab-${tab.id}`}
              data-tab={tab.id}
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              className={`trip-tab${isActive ? " is-active" : ""}`}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <Icon name={tab.icon} size={16} />
              <span>{tab.label}</span>
              {showChecklistCount ? (
                <span className="trip-tab__meta">
                  {checklistProgress.done}/{checklistProgress.total}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
