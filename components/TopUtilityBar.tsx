"use client";

import { useEffect, useRef, useState } from "react";
import { DropdownMenu } from "radix-ui";
import type { Trip } from "@/lib/types";
import { tripDisplayTitle, tripFlagCode } from "@/lib/format";
import { Icon } from "./Icon";
import { TripFlag } from "./TripFlag";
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
  if (trip.id === "trip-sapporo") return "삿포로 (26.12)";
  if (trip.id === "trip-sydney") return "시드니 (26.05)";
  return tripDisplayTitle(trip);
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
  const actionSelectedRef = useRef(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [isEditor, activeTripId]);

  function runMenuAction(action: () => void) {
    actionSelectedRef.current = true;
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
                  <TripFlag code={tripFlagCode(trip)} />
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
                  <Icon name="unlock" size={16} />
                  <span>편집 중</span>
                </button>

                <div className="utility-bar__more">
                  <DropdownMenu.Root open={menuOpen} onOpenChange={setMenuOpen}>
                    <DropdownMenu.Trigger asChild>
                      <button
                        type="button"
                        className={`tool-button utility-bar__more-btn${menuOpen ? " is-active" : ""}`}
                        disabled={busy}
                        aria-label="여행 도구 더보기"
                      >
                        <Icon name="moreHorizontal" size={16} />
                      </button>
                    </DropdownMenu.Trigger>

                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        className="utility-more__menu"
                        align="end"
                        sideOffset={6}
                        collisionPadding={12}
                        aria-label="여행 도구"
                        onCloseAutoFocus={(event) => {
                          if (actionSelectedRef.current) {
                            event.preventDefault();
                            actionSelectedRef.current = false;
                          }
                        }}
                      >
                        <DropdownMenu.Item
                          className="utility-more__item"
                          disabled={busy}
                          onSelect={() => runMenuAction(onNewTrip)}
                        >
                          <Icon name="plus" size={16} />
                          <span>새 여행 만들기</span>
                        </DropdownMenu.Item>
                        {canMutateTrip ? (
                          <DropdownMenu.Item
                            className="utility-more__item"
                            disabled={busy}
                            onSelect={() => runMenuAction(onEditTrip)}
                          >
                            <Icon name="edit" size={16} />
                            <span>여행 정보 편집</span>
                          </DropdownMenu.Item>
                        ) : null}
                        <DropdownMenu.Item
                          className="utility-more__item"
                          disabled={busy}
                          onSelect={() => runMenuAction(onDuplicateTrip)}
                        >
                          <Icon name="copy" size={16} />
                          <span>여행 복제</span>
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          className="utility-more__item"
                          disabled={busy}
                          onSelect={() => runMenuAction(onShareTrip)}
                        >
                          <Icon name="share" size={16} />
                          <span>공유 링크 관리</span>
                        </DropdownMenu.Item>
                        {canMutateTrip ? (
                          <>
                            <DropdownMenu.Item
                              className="utility-more__item"
                              disabled={busy}
                              onSelect={() => runMenuAction(onUndo)}
                            >
                              <Icon name="undo" size={16} />
                              <span>되돌리기</span>
                            </DropdownMenu.Item>
                            <DropdownMenu.Separator className="utility-more__divider" />
                            <DropdownMenu.Item
                              className="utility-more__item is-danger"
                              disabled={busy || !deleteAllowed}
                              onSelect={() => runMenuAction(onDeleteTrip)}
                            >
                              <Icon name="trash" size={16} />
                              <span>여행 삭제</span>
                            </DropdownMenu.Item>
                          </>
                        ) : null}
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                </div>
              </>
            ) : (
              <button
                type="button"
                className="tool-button"
                disabled={busy}
                onClick={onUnlockClick}
              >
                <Icon name="lock" size={16} />
                <span>편집 모드</span>
              </button>
            )}
            <button
              type="button"
              className={`tool-button utility-bar__chat-btn${chatOpen ? " is-primary" : ""}`}
              aria-pressed={chatOpen}
              onClick={onToggleChat}
            >
              <Icon name="messageSquare" size={16} />
              AI 채팅
            </button>
          </div>
          <ColorModeButton />
        </div>
      </div>
    </div>
  );
}
