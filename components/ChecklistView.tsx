"use client";

import { useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { ChecklistItem, ChecklistItemPatch } from "@/lib/types";
import { Icon } from "./Icon";

export type ChecklistViewProps = {
  items: ChecklistItem[];
  checkedIds: string[] | ReadonlySet<string>;
  isEditor: boolean;
  isSyncedToDb: boolean;
  onToggleItem: (itemId: string) => Promise<void> | void;
  onAddItem?: (item: Omit<ChecklistItem, "id">) => Promise<void> | void;
  onUpdateItem?: (itemId: string, patch: ChecklistItemPatch) => Promise<void> | void;
  onDeleteItem?: (itemId: string) => Promise<void> | void;
};

type ChecklistGroup = {
  category: string;
  items: ChecklistItem[];
  doneCount: number;
};

/** Pre-departure checklist tab with progress bar, category groups, and inline editor CRUD. */
export function ChecklistView({
  items,
  checkedIds,
  isEditor,
  isSyncedToDb,
  onToggleItem,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
}: ChecklistViewProps) {
  const headingId = useId();
  const categoryDatalistId = useId();

  const [onlyUnchecked, setOnlyUnchecked] = useState(false);
  const [groupDrafts, setGroupDrafts] = useState<Record<string, string>>({});
  const [newCategory, setNewCategory] = useState("");
  const [newText, setNewText] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editEssential, setEditEssential] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const busyRef = useRef(false);

  const checkedSet = useMemo(
    () => (Array.isArray(checkedIds) ? new Set(checkedIds) : checkedIds),
    [checkedIds],
  );

  const total = items.length;
  const done = useMemo(
    () => items.reduce((count, item) => count + (checkedSet.has(item.id) ? 1 : 0), 0),
    [items, checkedSet],
  );
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const isComplete = total > 0 && done === total;

  const groups = useMemo<ChecklistGroup[]>(() => {
    const grouped = new Map<string, ChecklistItem[]>();
    for (const item of items) {
      const cat = item.category.trim() || "일반 준비물";
      const list = grouped.get(cat);
      if (list) {
        list.push(item);
      } else {
        grouped.set(cat, [item]);
      }
    }
    return [...grouped.entries()].map(([category, groupItems]) => ({
      category,
      items: groupItems,
      doneCount: groupItems.filter((item) => checkedSet.has(item.id)).length,
    }));
  }, [items, checkedSet]);

  const categories = useMemo(() => groups.map((group) => group.category), [groups]);

  function startEdit(item: ChecklistItem) {
    setActionError("");
    setEditingId(item.id);
    setEditText(item.text);
    setEditNote(item.note ?? "");
    setEditCategory(item.category);
    setEditEssential(Boolean(item.essential));
  }

  function cancelEdit() {
    setActionError("");
    setEditingId(null);
  }

  async function runMutation(task: () => Promise<void> | void) {
    if (busy || busyRef.current) return;
    busyRef.current = true;
    setActionError("");
    setBusy(true);
    try {
      await task();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "체크리스트를 저장하지 못했습니다.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function handleToggle(itemId: string) {
    setActionError("");
    try {
      await onToggleItem(itemId);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "체크 상태를 저장하지 못했습니다.",
      );
    }
  }

  async function handleSaveEdit(event: FormEvent, item: ChecklistItem) {
    event.preventDefault();
    if (busy || busyRef.current || !onUpdateItem) return;
    const cleanText = editText.trim();
    if (!cleanText) return;

    await runMutation(async () => {
      await onUpdateItem(item.id, {
        text: cleanText,
        category: editCategory.trim() || item.category || "일반 준비물",
        note: editNote.trim(),
        essential: editEssential,
      });
      setEditingId(null);
    });
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  }

  async function handleDelete(itemId: string) {
    if (busy || busyRef.current || !onDeleteItem) return;
    await runMutation(async () => {
      await onDeleteItem(itemId);
      if (editingId === itemId) {
        setEditingId(null);
      }
    });
  }

  async function handleAddToCategory(event: FormEvent, category: string) {
    event.preventDefault();
    if (busy || busyRef.current || !onAddItem) return;
    const text = (groupDrafts[category] ?? "").trim();
    if (!text) return;

    await runMutation(async () => {
      await onAddItem({ category, text });
      setGroupDrafts((prev) => ({ ...prev, [category]: "" }));
    });
  }

  async function handleAddStandalone(event: FormEvent) {
    event.preventDefault();
    if (busy || busyRef.current || !onAddItem) return;
    const cleanText = newText.trim();
    if (!cleanText) return;
    const cleanCategory = newCategory.trim() || "일반 준비물";

    await runMutation(async () => {
      await onAddItem({ category: cleanCategory, text: cleanText });
      setNewCategory("");
      setNewText("");
    });
  }

  const visibleGroups = useMemo(
    () =>
      groups
        .map((group) => ({
          ...group,
          visibleItems: onlyUnchecked
            ? group.items.filter((item) => !checkedSet.has(item.id))
            : group.items,
        }))
        .filter((group) => group.visibleItems.length > 0),
    [groups, onlyUnchecked, checkedSet],
  );

  return (
    <main className="tab-stage" aria-label="출발 전 체크리스트">
      <section className="tab-section" aria-labelledby={headingId}>
        <div className="checklist-progress">
          <div className="checklist-progress__top">
            <div className="checklist-progress__info">
              <div className="checklist-progress__title-row">
                <h2 id={headingId} className="checklist-progress__title">
                  출발 전 체크리스트
                </h2>
                <span className={`checklist-progress__stats${isComplete ? " is-complete" : ""}`}>
                  {`${done}/${total} 완료 (${percent}%)`}
                </span>
              </div>
              <p className="checklist-progress__sync">
                {isSyncedToDb
                  ? "편집 중: 변경 시 모든 기기에 동기화"
                  : "읽기 모드: 이 기기에 저장"}
              </p>
            </div>

            <button
              type="button"
              className={`checklist-filter-btn${onlyUnchecked ? " is-active" : ""}`}
              aria-pressed={onlyUnchecked}
              onClick={() => setOnlyUnchecked((prev) => !prev)}
            >
              미완료만 보기
            </button>
          </div>

          <div
            className="checklist-progress__bar"
            role="progressbar"
            aria-label="체크리스트 완료율"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <div
              className={`checklist-progress__fill${isComplete ? " is-complete" : ""}`}
              style={{ transform: `scaleX(${percent / 100})` }}
            />
          </div>
        </div>

        {actionError ? (
          <p className="form-error" role="alert">
            {actionError}
          </p>
        ) : null}

        {total === 0 ? (
          <div className="tab-empty">
            <p>등록된 준비물이 없습니다.</p>
          </div>
        ) : visibleGroups.length === 0 ? (
          <div className="tab-empty">
            <p>남은 미완료 항목이 없습니다.</p>
            <button
              type="button"
              className="tool-button"
              onClick={() => setOnlyUnchecked(false)}
            >
              전체 항목 보기
            </button>
          </div>
        ) : (
          <div className="checklist-groups">
            {visibleGroups.map((group) => {
              const draft = groupDrafts[group.category] ?? "";
              const groupComplete =
                group.items.length > 0 && group.doneCount === group.items.length;

              return (
                <section key={group.category} className="checklist-group">
                  <div className="checklist-group__header">
                    <h3 className="checklist-group__title">{group.category}</h3>
                    <span className={`checklist-group__count${groupComplete ? " is-complete" : ""}`}>
                      {`${group.doneCount}/${group.items.length}`}
                    </span>
                  </div>

                  <div className="checklist-list">
                    {group.visibleItems.map((item) => {
                      const checked = checkedSet.has(item.id);
                      const isEditing = isEditor && editingId === item.id;

                      return (
                        <div
                          key={item.id}
                          className={`checklist-row${checked ? " is-checked" : ""}`}
                        >
                          {isEditing ? (
                            <form
                              className="checklist-inline-edit"
                              onSubmit={(event) => void handleSaveEdit(event, item)}
                              onKeyDown={handleEditKeyDown}
                            >
                              <div className="checklist-inline-edit__fields">
                                <input
                                  type="text"
                                  className="checklist-input"
                                  aria-label="항목 이름"
                                  placeholder="항목 이름"
                                  maxLength={240}
                                  value={editText}
                                  onChange={(event) => setEditText(event.target.value)}
                                  autoFocus
                                  required
                                />
                                <input
                                  type="text"
                                  className="checklist-input"
                                  aria-label="카테고리"
                                  placeholder="카테고리"
                                  maxLength={30}
                                  list={categoryDatalistId}
                                  value={editCategory}
                                  onChange={(event) => setEditCategory(event.target.value)}
                                />
                              </div>
                              <input
                                type="text"
                                className="checklist-input"
                                aria-label="메모 (선택)"
                                placeholder="메모 (선택)"
                                maxLength={600}
                                value={editNote}
                                onChange={(event) => setEditNote(event.target.value)}
                              />
                              <div className="checklist-inline-edit__bottom">
                                <label className="form-check">
                                  <input
                                    type="checkbox"
                                    checked={editEssential}
                                    onChange={(event) =>
                                      setEditEssential(event.target.checked)
                                    }
                                  />
                                  <span>필수</span>
                                </label>
                                <div className="checklist-inline-edit__btns">
                                  <button
                                    type="button"
                                    className="btn btn--ghost"
                                    onClick={cancelEdit}
                                    disabled={busy}
                                  >
                                    취소
                                  </button>
                                  <button
                                    type="submit"
                                    className="btn btn--primary"
                                    disabled={busy || !editText.trim()}
                                  >
                                    저장
                                  </button>
                                </div>
                              </div>
                            </form>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="checklist-check"
                                aria-pressed={checked}
                                aria-label={`${item.text} ${checked ? "완료 취소" : "완료 표시"}`}
                                onClick={() => void handleToggle(item.id)}
                              >
                                <Icon name="check" size={16} />
                              </button>

                              <div className="checklist-row__body">
                                <div className="checklist-row__main">
                                  <span className="checklist-row__text">{item.text}</span>
                                  {item.essential ? (
                                    <span className="checklist-essential">필수</span>
                                  ) : null}
                                </div>
                                {item.note ? (
                                  <p className="checklist-row__note">{item.note}</p>
                                ) : null}
                              </div>

                              {isEditor ? (
                                <div className="checklist-row__actions">
                                  {onUpdateItem ? (
                                    <button
                                      type="button"
                                      className="checklist-action-btn"
                                      aria-label={`${item.text} 수정`}
                                      onClick={() => startEdit(item)}
                                      disabled={busy}
                                    >
                                      <Icon name="edit" size={16} />
                                    </button>
                                  ) : null}
                                  {onDeleteItem ? (
                                    <button
                                      type="button"
                                      className="checklist-action-btn is-danger"
                                      aria-label={`${item.text} 삭제`}
                                      onClick={() => void handleDelete(item.id)}
                                      disabled={busy}
                                    >
                                      <Icon name="trash" size={16} />
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {isEditor && onAddItem ? (
                    <form
                      className="checklist-add"
                      onSubmit={(event) => void handleAddToCategory(event, group.category)}
                    >
                      <input
                        type="text"
                        className="checklist-input"
                        aria-label={`${group.category}에 항목 추가`}
                        placeholder="항목 추가"
                        maxLength={240}
                        value={draft}
                        onChange={(event) =>
                          setGroupDrafts((prev) => ({
                            ...prev,
                            [group.category]: event.target.value,
                          }))
                        }
                      />
                      <button
                        type="submit"
                        className="checklist-add__submit"
                        disabled={busy || !draft.trim()}
                      >
                        추가
                      </button>
                    </form>
                  ) : null}
                </section>
              );
            })}
          </div>
        )}

        {isEditor && onAddItem ? (
          <>
            <datalist id={categoryDatalistId}>
              {categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
            <form
              className="checklist-add checklist-add--standalone"
              aria-label="새 카테고리 · 항목 추가"
              onSubmit={(event) => void handleAddStandalone(event)}
            >
              <input
                type="text"
                className="checklist-input checklist-input--category"
                aria-label="카테고리"
                placeholder="새 카테고리 (예: 의류)"
                maxLength={30}
                list={categoryDatalistId}
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
              />
              <input
                type="text"
                className="checklist-input"
                aria-label="항목 이름"
                placeholder="항목 이름"
                maxLength={240}
                value={newText}
                onChange={(event) => setNewText(event.target.value)}
              />
              <button
                type="submit"
                className="checklist-add__submit"
                disabled={busy || !newText.trim()}
              >
                + 새 카테고리 · 항목 추가
              </button>
            </form>
          </>
        ) : null}
      </section>
    </main>
  );
}
