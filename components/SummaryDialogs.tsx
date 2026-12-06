"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { safeHeroUrl } from "@/lib/format";
import type { FlightLeg, Hotel, TransportInfo } from "@/lib/types";
import { Modal } from "./Modal";

export type FlightFormValues = {
  label: string;
  airline: string;
  flightNumber: string;
  date: string;
  from: string;
  to: string;
  departTime: string;
  arriveTime: string;
  duration: string;
  terminal: string;
  note: string;
};

export type HotelFormValues = {
  displayName: string;
  name: string;
  address: string;
  query: string;
  note: string;
};

export type TransportFormValues = {
  title: string;
  subtitle: string;
  badge: string;
  tags: string[];
  details: string[];
  linkUrl: string;
  linkLabel: string;
};

function DialogFooter({
  formId,
  submitLabel,
  busy,
  onClose,
  onDelete,
}: {
  formId: string;
  submitLabel: string;
  busy: boolean;
  onClose: () => void;
  onDelete?: () => void;
}) {
  return (
    <>
      {onDelete ? (
        <button
          type="button"
          className="btn btn--danger"
          disabled={busy}
          onClick={onDelete}
        >
          삭제
        </button>
      ) : null}
      <div className="modal-footer__end">
        <button
          type="button"
          className="btn btn--ghost"
          disabled={busy}
          onClick={onClose}
        >
          취소
        </button>
        <button
          type="submit"
          form={formId}
          className="btn btn--primary"
          disabled={busy}
        >
          {busy ? "저장 중..." : submitLabel}
        </button>
      </div>
    </>
  );
}

export type FlightDialogProps = {
  open: boolean;
  mode: "add" | "edit";
  flight?: FlightLeg | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: FlightFormValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

/** Modal dialog for adding or editing a flight leg in the Summary tab. */
export function FlightDialog({
  open,
  mode,
  flight,
  busy = false,
  onClose,
  onSave,
  onDelete,
}: FlightDialogProps) {
  const formId = useId();
  const [label, setLabel] = useState("");
  const [airline, setAirline] = useState("");
  const [flightNumber, setFlightNumber] = useState("");
  const [date, setDate] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [departTime, setDepartTime] = useState("");
  const [arriveTime, setArriveTime] = useState("");
  const [duration, setDuration] = useState("");
  const [terminal, setTerminal] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (mode === "edit" && flight) {
      setLabel(flight.label);
      setAirline(flight.airline);
      setFlightNumber(flight.flightNumber);
      setDate(flight.date);
      setFrom(flight.from);
      setTo(flight.to);
      setDepartTime(flight.departTime);
      setArriveTime(flight.arriveTime);
      setDuration(flight.duration ?? "");
      setTerminal(flight.terminal ?? "");
      setNote(flight.note ?? "");
      return;
    }
    setLabel("가는 편");
    setAirline("");
    setFlightNumber("");
    setDate("");
    setFrom("");
    setTo("");
    setDepartTime("");
    setArriveTime("");
    setDuration("");
    setTerminal("");
    setNote("");
  }, [open, mode, flight]);

  const isWorking = busy || submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanFlightNumber = flightNumber.trim();
    const cleanFrom = from.trim();
    const cleanTo = to.trim();
    if (!cleanFlightNumber && !(cleanFrom && cleanTo)) {
      setError("편명 또는 출발지·도착지를 입력해 주세요.");
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      await onSave({
        label: label.trim() || "항공편",
        airline: airline.trim(),
        flightNumber: cleanFlightNumber,
        date: date.trim(),
        from: cleanFrom,
        to: cleanTo,
        departTime: departTime.trim(),
        arriveTime: arriveTime.trim(),
        duration: duration.trim(),
        terminal: terminal.trim(),
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "항공편을 저장하지 못했습니다.");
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
      setError(err instanceof Error ? err.message : "항공편을 삭제하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={mode === "add" ? "항공편 추가" : "항공편 수정"}
      onClose={onClose}
      footer={
        <DialogFooter
          formId={formId}
          submitLabel={mode === "add" ? "추가" : "저장"}
          busy={isWorking}
          onClose={onClose}
          onDelete={mode === "edit" && onDelete ? () => void handleDelete() : undefined}
        />
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit}>
        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-label`}>구분</label>
            <input
              id={`${formId}-label`}
              data-autofocus
              type="text"
              maxLength={120}
              placeholder="예: 가는 편, 오는 편"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-date`}>날짜 (선택)</label>
            <input
              id={`${formId}-date`}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-airline`}>항공사 (선택)</label>
            <input
              id={`${formId}-airline`}
              type="text"
              maxLength={120}
              placeholder="예: 대한항공"
              value={airline}
              onChange={(event) => setAirline(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-flightNumber`}>편명</label>
            <input
              id={`${formId}-flightNumber`}
              type="text"
              maxLength={30}
              placeholder="예: KE 765"
              value={flightNumber}
              onChange={(event) => setFlightNumber(event.target.value)}
            />
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-from`}>출발지</label>
            <input
              id={`${formId}-from`}
              type="text"
              maxLength={120}
              placeholder="예: 인천 (ICN)"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-to`}>도착지</label>
            <input
              id={`${formId}-to`}
              type="text"
              maxLength={120}
              placeholder="예: 신치토세 (CTS)"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-departTime`}>출발 시각</label>
            <input
              id={`${formId}-departTime`}
              type="text"
              maxLength={24}
              placeholder="예: 10:05"
              value={departTime}
              onChange={(event) => setDepartTime(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-arriveTime`}>도착 시각</label>
            <input
              id={`${formId}-arriveTime`}
              type="text"
              maxLength={24}
              placeholder="예: 12:50"
              value={arriveTime}
              onChange={(event) => setArriveTime(event.target.value)}
            />
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-duration`}>소요 시간 (선택)</label>
            <input
              id={`${formId}-duration`}
              type="text"
              maxLength={24}
              placeholder="예: 2시간 45분"
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-terminal`}>터미널 (선택)</label>
            <input
              id={`${formId}-terminal`}
              type="text"
              maxLength={120}
              placeholder="예: 인천 제2여객터미널"
              value={terminal}
              onChange={(event) => setTerminal(event.target.value)}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-note`}>메모 (선택)</label>
          <textarea
            id={`${formId}-note`}
            maxLength={600}
            placeholder="체크인 시간, 수하물, 패스트트랙 등"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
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

export type HotelDialogProps = {
  open: boolean;
  hotel?: Hotel | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: HotelFormValues) => Promise<void> | void;
};

/** Modal dialog for editing trip hotel metadata via `set_hotel`. */
export function HotelDialog({
  open,
  hotel,
  busy = false,
  onClose,
  onSave,
}: HotelDialogProps) {
  const formId = useId();
  const [displayName, setDisplayName] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [query, setQuery] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    setDisplayName(hotel?.displayName ?? "");
    setName(hotel?.name ?? "");
    setAddress(hotel?.address ?? "");
    setQuery(hotel?.query ?? "");
    setNote(hotel?.note ?? "");
  }, [open, hotel]);

  const isWorking = busy || submitting;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const cleanDisplay = displayName.trim();
    const cleanName = name.trim();
    if (!cleanDisplay && !cleanName) {
      setError("숙소 이름을 입력해 주세요.");
      return;
    }

    const resolvedName = cleanName || cleanDisplay;
    const resolvedDisplay = cleanDisplay || cleanName;
    const resolvedQuery = query.trim() || resolvedName;

    setError("");
    setSubmitting(true);
    try {
      await onSave({
        displayName: resolvedDisplay,
        name: resolvedName,
        address: address.trim(),
        query: resolvedQuery,
        note: note.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "숙소 정보를 저장하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="숙소 정보 수정"
      onClose={onClose}
      footer={
        <DialogFooter
          formId={formId}
          submitLabel="저장"
          busy={isWorking}
          onClose={onClose}
        />
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor={`${formId}-displayName`}>표시 이름</label>
          <input
            id={`${formId}-displayName`}
            data-autofocus
            type="text"
            maxLength={120}
            placeholder="예: 삿포로 호텔 바이 그랑벨"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-name`}>원어 / 공식 숙소명</label>
          <input
            id={`${formId}-name`}
            type="text"
            maxLength={120}
            placeholder="예: SAPPORO HOTEL by GRANBELL"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-address`}>주소 (선택)</label>
          <input
            id={`${formId}-address`}
            type="text"
            maxLength={200}
            placeholder="도로명 또는 우편번호 포함 주소"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-query`}>Google Maps 검색어 (선택)</label>
          <input
            id={`${formId}-query`}
            type="text"
            maxLength={200}
            placeholder="비워 두면 숙소 이름으로 검색합니다"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-note`}>메모 (선택)</label>
          <textarea
            id={`${formId}-note`}
            maxLength={600}
            placeholder="체크인/체크아웃 시각, 객실 타입 등"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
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

export type TransportDialogProps = {
  open: boolean;
  mode: "add" | "edit";
  transport?: TransportInfo | null;
  busy?: boolean;
  onClose: () => void;
  onSave: (values: TransportFormValues) => Promise<void> | void;
  onDelete?: () => Promise<void> | void;
};

/** Modal dialog for adding or editing airport transfer / key transport info. */
export function TransportDialog({
  open,
  mode,
  transport,
  busy = false,
  onClose,
  onSave,
  onDelete,
}: TransportDialogProps) {
  const formId = useId();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [badge, setBadge] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [detailsInput, setDetailsInput] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkLabel, setLinkLabel] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (mode === "edit" && transport) {
      setTitle(transport.title);
      setSubtitle(transport.subtitle ?? "");
      setBadge(transport.badge ?? "");
      setTagsInput(transport.tags.join(", "));
      setDetailsInput(transport.details.join("\n"));
      setLinkUrl(transport.linkUrl ?? "");
      setLinkLabel(transport.linkLabel ?? "");
      return;
    }
    setTitle("");
    setSubtitle("");
    setBadge("");
    setTagsInput("");
    setDetailsInput("");
    setLinkUrl("");
    setLinkLabel("");
  }, [open, mode, transport]);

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

    const tags = tagsInput
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 10);

    const details = detailsInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);

    setError("");
    setSubmitting(true);
    try {
      await onSave({
        title: cleanTitle,
        subtitle: subtitle.trim(),
        badge: badge.trim(),
        tags,
        details,
        linkUrl: validLinkUrl,
        linkLabel: linkLabel.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "교통 정보를 저장하지 못했습니다.");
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
      setError(err instanceof Error ? err.message : "교통 정보를 삭제하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title={mode === "add" ? "이동 · 핵심 정보 추가" : "이동 · 핵심 정보 수정"}
      onClose={onClose}
      footer={
        <DialogFooter
          formId={formId}
          submitLabel={mode === "add" ? "추가" : "저장"}
          busy={isWorking}
          onClose={onClose}
          onDelete={mode === "edit" && onDelete ? () => void handleDelete() : undefined}
        />
      }
    >
      <form id={formId} className="form-grid" onSubmit={handleSubmit}>
        <div className="form-field">
          <label htmlFor={`${formId}-title`}>제목</label>
          <input
            id={`${formId}-title`}
            data-autofocus
            type="text"
            maxLength={120}
            placeholder="예: 신치토세공항 → 삿포로역"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
          />
        </div>

        <div className="form-row-2">
          <div className="form-field">
            <label htmlFor={`${formId}-subtitle`}>부제 (선택)</label>
            <input
              id={`${formId}-subtitle`}
              type="text"
              maxLength={120}
              placeholder="예: JR 쾌속 에어포트"
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
            />
          </div>
          <div className="form-field">
            <label htmlFor={`${formId}-badge`}>핵심 배지 (선택)</label>
            <input
              id={`${formId}-badge`}
              type="text"
              maxLength={30}
              placeholder="예: 약 37분 · 1,230엔"
              value={badge}
              onChange={(event) => setBadge(event.target.value)}
            />
          </div>
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-tags`}>태그 (쉼표로 구분)</label>
          <input
            id={`${formId}-tags`}
            type="text"
            maxLength={320}
            placeholder="예: 배차 10~15분, 자유석 Suica 태그"
            value={tagsInput}
            onChange={(event) => setTagsInput(event.target.value)}
          />
        </div>

        <div className="form-field">
          <label htmlFor={`${formId}-details`}>세부 안내 (줄바꿈으로 항목 구분)</label>
          <textarea
            id={`${formId}-details`}
            maxLength={2800}
            placeholder="한 줄에 하나씩 안내 사항을 입력하세요"
            value={detailsInput}
            onChange={(event) => setDetailsInput(event.target.value)}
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
              placeholder="예: 시간표 보기"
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
