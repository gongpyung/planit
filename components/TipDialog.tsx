"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { safeHeroUrl } from "@/lib/format";
import { TIP_TONES, type TipTone, type TripTip } from "@/lib/types";
import { Modal } from "./Modal";

const TIP_CATEGORY_PRESETS = [
  "결제",
  "ATM",
  "교통카드",
  "임산부·공항",
  "식당·에티켓",
] as const;

const TIP_TONE_LABELS: Record<TipTone, string> = {
  neutral: "일반",
  positive: "추천/무료",
  warning: "주의",
  accent: "강조",
};

export type TipFormValues = {
  category: string;
  title: string;
  badge: string;
  tone: TipTone;
  bullets: string[];
  location: string;
  linkUrl: string;
  linkLabel: string;
};

export type TipDialogProps = {
  open: boolean;
  mode: "add" | "edit";
  tip?: TripTip | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: TipFormValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

/** Modal dialog for adding or editing a travel tip card. */
export function TipDialog({
  open,
  mode,
  tip,
  busy = false,
  onClose,
  onSave,
  onDelete,
}: TipDialogProps) {
  const formId = useId();
  const categoryListId = useId();
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [badge, setBadge] = useState("");
  const [tone, setTone] = useState<TipTone>("neutral");
  const [bulletsInput, setBulletsInput] = useState("");
  const [location, setLocation] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (mode === "edit" && tip) {
      setCategory(tip.category);
      setTitle(tip.title);
      setBadge(tip.badge ?? "");
      setTone(tip.tone && TIP_TONES.includes(tip.tone) ? tip.tone : "neutral");
      setBulletsInput((tip.bullets ?? []).join("\n"));
      setLocation(tip.location ?? "");
      setLinkUrl(tip.linkUrl ?? "");
      setLinkLabel(tip.linkLabel ?? "");
      return;
    }
    setCategory("");
    setTitle("");
    setBadge("");
    setTone("neutral");
    setBulletsInput("");
    setLocation("");
    setLinkUrl("");
    setLinkLabel("");
  }, [open, mode, tip]);

  const isWorking = busy || submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("제목을 입력해 주세요.");
      return;
    }

    const trimmedUrl = linkUrl.trim();
    const validLinkUrl = trimmedUrl ? safeHeroUrl(trimmedUrl) : "";
    if (trimmedUrl && !validLinkUrl) {
      setError("링크 URL은 http:// 또는 https:// 주소여야 합니다.");
      return;
    }

    const bullets = bulletsInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);

    setError("");
    setSubmitting(true);
    try {
      await onSave({
        category: category.trim() || "일반",
        title: cleanTitle,
        badge: badge.trim(),
        tone,
        bullets,
        location: location.trim(),
        linkUrl: validLinkUrl,
        linkLabel: linkLabel.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "여행 팁을 저장하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setError("");
    setSubmitting(true);
    try {
      await onDelete();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "여행 팁을 삭제하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={mode === "add" ? "여행 팁 추가" : "여행 팁 수정"}
      onClose={onClose}
      footer={
        <>
          {mode === "edit" && onDelete ? (
            <button
              type="button"
              className="btn btn--danger"
              disabled={isWorking}
              onClick={() => void handleDelete()}
            >
              삭제
            </button>
          ) : null}
          <div className="modal-footer__end">
            <button
              type="button"
              className="btn btn--ghost"
              disabled={isWorking}
              onClick={onClose}
            >
              취소
            </button>
            <button
              type="submit"
              form={formId}
              className="btn btn--primary"
              disabled={isWorking}
            >
              {isWorking ? "저장 중..." : mode === "add" ? "추가" : "저장"}
            </button>
          </div>
        </>
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit}>
        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-category`}>카테고리</label>
            <input
              id={`${formId}-category`}
              data-autofocus
              type="text"
              maxLength={30}
              list={categoryListId}
              placeholder="예: 결제, ATM, 교통카드"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            />
            <datalist id={categoryListId}>
              {TIP_CATEGORY_PRESETS.map((preset) => (
                <option key={preset} value={preset} />
              ))}
            </datalist>
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-tone`}>배지 스타일</label>
            <select
              id={`${formId}-tone`}
              value={tone}
              onChange={(event) => setTone(event.target.value as TipTone)}
            >
              {TIP_TONES.map((option) => (
                <option key={option} value={option}>
                  {TIP_TONE_LABELS[option]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-title`}>제목</label>
          <input
            id={`${formId}-title`}
            type="text"
            maxLength={120}
            placeholder="예: 세븐일레븐 ATM 엔화 인출"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-badge`}>배지 문구 (선택)</label>
            <input
              id={`${formId}-badge`}
              type="text"
              maxLength={30}
              placeholder="예: 수수료 무료"
              value={badge}
              onChange={(event) => setBadge(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-location`}>장소·위치 (선택)</label>
            <input
              id={`${formId}-location`}
              type="text"
              maxLength={120}
              placeholder="예: 신치토세 공항 국제선 2층"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-bullets`}>내용 (줄바꿈으로 항목 구분)</label>
          <textarea
            id={`${formId}-bullets`}
            maxLength={2800}
            placeholder="한 줄에 하나씩 팁 내용을 입력하세요"
            value={bulletsInput}
            onChange={(event) => setBulletsInput(event.target.value)}
          />
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-linkUrl`}>참고 링크 URL (선택)</label>
            <input
              id={`${formId}-linkUrl`}
              type="url"
              maxLength={600}
              placeholder="https://..."
              value={linkUrl}
              onChange={(event) => setLinkUrl(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-linkLabel`}>링크 버튼 문구 (선택)</label>
            <input
              id={`${formId}-linkLabel`}
              type="text"
              maxLength={120}
              placeholder="예: 공식 안내 보기"
              value={linkLabel}
              onChange={(event) => setLinkLabel(event.target.value)}
            />
          </div>
        </div>

        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
