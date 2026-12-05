"use client";

import { useEffect, useRef, useState } from "react";
import type { Trip } from "@/lib/types";
import { Icon } from "./Icon";
import { ColorModeButton } from "./ColorModeButton";

export type TopUtilityBarProps = {
  trips: Trip[];
  activeTripId: string;
  isEditor: boolean;
  isReadOnlyTrip?: boolean;
  chatOpen: boolean;
  canDelete?: boolean;
  busy?: boolean;
  onSelectTrip: (tripId: string) => void;
  onNewTrip: () => void;
  onEditTrip: () => void;
  onDuplicateTrip: () => void;
  onDeleteTrip: () => void;
  onShareTrip: () => void;
  onUndo: () => void;
  onUnlockClick: () => void;
  onLockClick: () => void;
  onToggleChat: () => void;
};

function tripTabLabel(trip: Trip): string {
  if (trip.id === "trip-sapporo") return "🇯🇵 삿포로 (26.12)";
  if (trip.id === "trip-sydney") return "🇦🇺 시드니 (26.05)";
  return trip.title;
}

export function TopUtilityBar({
  trips,
  activeTripId,
  isEditor,
  isReadOnlyTrip = false,
  chatOpen,
  canDelete,
  busy = false,
  onSelectTrip,
  onNewTrip,
  onEditTrip,
  onDuplicateTrip,
  onDeleteTrip,
  onShareTrip,
  onUndo,
  onUnlockClick,
  onLockClick,
  onToggleChat,
}: TopUtilityBarProps) {
  const canMutateTrip = isEditor && !isReadOnlyTrip;
  const deleteAllowed = canDelete ?? trips.length > 1;
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [isEditor, activeTripId]);

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [menuOpen]);

  function runMenuAction(action: () => void) {
    setMenuOpen(false);
    action();
  }

  return (
    <div className="utility-bar">
      <div className="utility-bar__inner">
        <div className="utility-bar__left">
          <nav className="utility-bar__trips" aria-label="여행 전환">
            {trips.map((trip) => {
              const isActive = trip.id === activeTripId;
              return (
                <button
                  key={trip.id}
                  type="button"
                  className={`trip-pill${isActive ? " is-active" : ""}`}
                  aria-pressed={isActive}
                  onClick={() => onSelectTrip(trip.id)}
                >
                  {tripTabLabel(trip)}
                </button>
              );
            })}
            {isEditor ? (
              <button
                type="button"
                className="trip-pill trip-pill--add"
                disabled={busy}
                onClick={onNewTrip}
              >
                + 새 여행
              </button>
            ) : null}
          </nav>
        </div>

        <div className="utility-bar__right">
          {isEditor ? (
            <div className="utility-bar__tools" role="group" aria-label="여행 도구">
              {canMutateTrip ? (
                <button type="button" className="tool-button" disabled={busy} onClick={onEditTrip}>
                  편집
                </button>
              ) : null}
              <button type="button" className="tool-button" disabled={busy} onClick={onDuplicateTrip}>
                복제
              </button>
              {canMutateTrip ? (
                <button
                  type="button"
                  className="tool-button is-danger"
                  disabled={busy || !deleteAllowed}
                  title={deleteAllowed ? "현재 여행 삭제" : "마지막 여행은 삭제할 수 없습니다"}
                  onClick={onDeleteTrip}
                >
                  삭제
                </button>
              ) : null}
              <button type="button" className="tool-button" disabled={busy} onClick={onShareTrip}>
                공유
              </button>
              {canMutateTrip ? (
                <button type="button" className="tool-button" disabled={busy} onClick={onUndo}>
                  되돌리기
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="utility-bar__auth">
            {isEditor ? (
              <>
                <button
                  type="button"
                  className="tool-button is-active"
                  disabled={busy}
                  onClick={onLockClick}
                  title="클릭하면 읽기 전용으로 잠급니다"
                >
                  <span aria-hidden="true">🔓</span>
                  <span>편집 중</span>
                </button>

                <div ref={moreRef} className="utility-bar__more">
                  <button
                    type="button"
                    className={`tool-button utility-bar__more-btn${menuOpen ? " is-active" : ""}`}
                    disabled={busy}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    aria-label="여행 도구 더보기"
                    onClick={() => setMenuOpen((prev) => !prev)}
                  >
                    <Icon name="moreHorizontal" size={18} />
                  </button>

                  {menuOpen ? (
                    <>
                      <div
                        className="utility-more__backdrop"
                        aria-hidden="true"
                        onClick={() => setMenuOpen(false)}
                      />
                      <div className="utility-more__menu" role="menu" aria-label="여행 도구">
                        <button
                          type="button"
                          role="menuitem"
                          className="utility-more__item"
                          disabled={busy}
                          onClick={() => runMenuAction(onNewTrip)}
                        >
                          <Icon name="plus" size={15} />
                          <span>새 여행 만들기</span>
                        </button>
                        {canMutateTrip ? (
                          <button
                            type="button"
                            role="menuitem"
                            className="utility-more__item"
                            disabled={busy}
                            onClick={() => runMenuAction(onEditTrip)}
                          >
                            <Icon name="edit" size={15} />
                            <span>여행 정보 편집</span>
                          </button>
                        ) : null}
                        <button
                          type="button"
                          role="menuitem"
                          className="utility-more__item"
                          disabled={busy}
                          onClick={() => runMenuAction(onDuplicateTrip)}
                        >
                          <Icon name="copy" size={15} />
                          <span>여행 복제</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          className="utility-more__item"
                          disabled={busy}
                          onClick={() => runMenuAction(onShareTrip)}
                        >
                          <Icon name="share" size={15} />
                          <span>공유 링크 관리</span>
                        </button>
                        {canMutateTrip ? (
                          <>
                            <button
                              type="button"
                              role="menuitem"
                              className="utility-more__item"
                              disabled={busy}
                              onClick={() => runMenuAction(onUndo)}
                            >
                              <Icon name="undo" size={15} />
                              <span>되돌리기</span>
                            </button>
                            <div className="utility-more__divider" role="separator" />
                            <button
                              type="button"
                              role="menuitem"
                              className="utility-more__item is-danger"
                              disabled={busy || !deleteAllowed}
                              onClick={() => runMenuAction(onDeleteTrip)}
                            >
                              <Icon name="trash" size={15} />
                              <span>여행 삭제</span>
                            </button>
                          </>
                        ) : null}
                      </div>
                    </>
                  ) : null}
                </div>
              </>
            ) : (
              <button
                type="button"
                className="tool-button"
                disabled={busy}
                onClick={onUnlockClick}
              >
                <span aria-hidden="true">🔒</span>
                <span>편집 모드</span>
              </button>
            )}
            <button
              type="button"
              className={`tool-button utility-bar__chat-btn${chatOpen ? " is-primary" : ""}`}
              aria-pressed={chatOpen}
              onClick={onToggleChat}
            >
              <Icon name="sparkles" size={15} />
              AI 채팅
            </button>
          </div>
          <ColorModeButton />
        </div>
      </div>
    </div>
  );
}
