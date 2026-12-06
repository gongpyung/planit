"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DayChips } from "@/components/CategoryFilter";
import { ChatPanel } from "@/components/ChatPanel";
import { ChecklistView } from "@/components/ChecklistView";
import { DayNav } from "@/components/DayNav";
import { ItineraryList } from "@/components/ItineraryList";
import { MapPanel } from "@/components/MapPanel";
import { Modal } from "@/components/Modal";
import { PageSkeleton } from "@/components/PageSkeleton";
import { PasscodeModal } from "@/components/PasscodeModal";
import { ShareModal } from "@/components/ShareModal";
import { StopDialog, type StopFormValues } from "@/components/StopDialog";
import {
  FlightDialog,
  HotelDialog,
  TransportDialog,
  type FlightFormValues,
  type HotelFormValues,
  type TransportFormValues,
} from "@/components/SummaryDialogs";
import { SummaryView } from "@/components/SummaryView";
import { TipDialog, type TipFormValues } from "@/components/TipDialog";
import { TipsView } from "@/components/TipsView";
import { TopUtilityBar } from "@/components/TopUtilityBar";
import { TripDialog, type TripFormValues } from "@/components/TripDialog";
import { TripHeader } from "@/components/TripHeader";
import { TripTabs } from "@/components/TripTabs";
import {
  addDays,
  defaultTabForTrip,
  isIsoDate,
  isPastTrip,
  monthDay,
  parseLocationHash,
  toIso,
  tripDisplayTitle,
} from "@/lib/format";
import { newId } from "@/lib/ids";
import { LABELS } from "@/lib/labels";
import type {
  ChecklistItem,
  ChecklistItemPatch,
  FlightLeg,
  PatchProposal,
  Stop,
  TransportInfo,
  TravelMode,
  Trip,
  TripTab,
  TripTip,
} from "@/lib/types";
import { ChatUnauthorizedError, useAgentChat } from "@/lib/useAgentChat";
import {
  checklistCheckedKey,
  type InitialTripsState,
  useTrips,
} from "@/lib/useTrips";

type StopDialogState =
  | { open: false }
  | { open: true; mode: "add"; dayId: string }
  | {
      open: true;
      mode: "edit";
      dayId: string;
      stop: Stop;
      stopIndex: number;
      totalStops: number;
    };

type FlightDialogState =
  | { open: false }
  | { open: true; mode: "add" }
  | { open: true; mode: "edit"; flight: FlightLeg };

type TransportDialogState =
  | { open: false }
  | { open: true; mode: "add" }
  | { open: true; mode: "edit"; transport: TransportInfo };

type TipDialogState =
  | { open: false }
  | { open: true; mode: "add" }
  | { open: true; mode: "edit"; tip: TripTip };

type ConfirmDialogState = {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => Promise<void> | void;
} | null;

type ToastState = {
  id: number;
  message: string;
  canUndo?: boolean;
} | null;

export function HomeClient({ initial }: { initial: InitialTripsState }) {
  const {
    trips,
    activeTrip,
    setActiveTripId,
    isEditor,
    loading,
    busy,
    error: tripsError,
    clearError,
    canUndo,
    refreshTrips,
    unlock,
    lock,
    markUnauthorized,
    createTrip,
    updateTripMeta,
    duplicateTrip,
    deleteTrip,
    applyOps,
    undo,
    getVisited,
    toggleVisited,
    toggleChecklistItem,
  } = useTrips(initial);

  const [activeTab, setActiveTab] = useState<TripTab>(() =>
    initial.trips[0] ? defaultTabForTrip(initial.trips[0]) : "summary",
  );
  const [activeDay, setActiveDay] = useState("all");
  const [selectedStop, setSelectedStop] = useState<{ dayId: string; stopId: string } | null>(
    null,
  );
  const [inlineMapStop, setInlineMapStop] = useState<{ dayId: string; stopId: string } | null>(
    null,
  );
  const [flashingStopIds, setFlashingStopIds] = useState<string[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [passcodeOpen, setPasscodeOpen] = useState(false);
  const [pendingUnlockAction, setPendingUnlockAction] = useState<"openChat" | null>(null);
  const [tripDialog, setTripDialog] = useState<{
    open: boolean;
    mode: "create" | "edit";
  }>({ open: false, mode: "create" });
  const [stopDialog, setStopDialog] = useState<StopDialogState>({ open: false });
  const [flightDialog, setFlightDialog] = useState<FlightDialogState>({ open: false });
  const [hotelDialogOpen, setHotelDialogOpen] = useState(false);
  const [transportDialog, setTransportDialog] = useState<TransportDialogState>({ open: false });
  const [tipDialog, setTipDialog] = useState<TipDialogState>({ open: false });
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [applyingProposalId, setApplyingProposalId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [hashReady, setHashReady] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const hashInitializedRef = useRef(false);
  const itineraryRef = useRef<HTMLElement>(null);
  const flashTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, options?: { canUndo?: boolean }) => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const id = Date.now();
      setToast({ id, message, canUndo: options?.canUndo });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.id === id ? null : prev));
      }, 4500);
    },
    [],
  );

  const handleChatUnauthorized = useCallback(() => {
    markUnauthorized();
    showToast("편집 세션이 만료되었습니다. 다시 잠금 해제해 주세요.");
  }, [markUnauthorized, showToast]);

  const chat = useAgentChat({
    tripId: activeTrip?.id ?? "",
    isEditor,
    onUnauthorized: handleChatUnauthorized,
  });

  const isReadOnlyTrip = Boolean(activeTrip && isPastTrip(activeTrip));
  const canEditTrip = isEditor && !isReadOnlyTrip;
  const effectiveChatOpen = chatOpen && isEditor;

  useEffect(() => {
    if (!isEditor) {
      setChatOpen(false);
    }
  }, [isEditor]);

  useEffect(() => {
    if (!canEditTrip) {
      setStopDialog({ open: false });
      setFlightDialog({ open: false });
      setHotelDialogOpen(false);
      setTransportDialog({ open: false });
      setTipDialog({ open: false });
      setTripDialog((prev) => (prev.mode === "edit" ? { ...prev, open: false } : prev));
    }
  }, [canEditTrip]);

  const flashStops = useCallback((stopIds: string[]) => {
    if (stopIds.length === 0) return;
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setFlashingStopIds(stopIds);
    flashTimerRef.current = window.setTimeout(() => {
      setFlashingStopIds([]);
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = activeTrip?.theme || "airbnb";
  }, [activeTrip?.theme]);

  useEffect(() => {
    if (tripsError) {
      showToast(tripsError);
    }
  }, [tripsError, showToast]);

  const effectiveActiveDay = useMemo(() => {
    if (!activeTrip) return "all";
    if (activeDay !== "all" && activeTrip.days.some((day) => day.id === activeDay)) {
      return activeDay;
    }
    return "all";
  }, [activeTrip, activeDay]);

  const resolvedDay = useMemo(
    () => activeTrip?.days.find((day) => day.id === selectedStop?.dayId) ?? null,
    [activeTrip, selectedStop],
  );

  const resolvedStop = useMemo(
    () => resolvedDay?.stops.find((stop) => stop.id === selectedStop?.stopId) ?? null,
    [resolvedDay, selectedStop],
  );

  const resolvedInlineStop = useMemo(() => {
    if (!activeTrip || !inlineMapStop) return null;
    const day = activeTrip.days.find((d) => d.id === inlineMapStop.dayId);
    if (!day || !day.stops.some((s) => s.id === inlineMapStop.stopId)) return null;
    return inlineMapStop;
  }, [activeTrip, inlineMapStop]);

  const applyHash = useCallback(
    (rawHash: string, availableTrips: Trip[]): boolean => {
      const parsed = parseLocationHash(rawHash);
      if (!parsed.tripId) return false;
      const matchedTrip = availableTrips.find((t) => t.id === parsed.tripId);
      if (!matchedTrip) return false;

      setActiveTripId(matchedTrip.id);
      setInlineMapStop(null);

      if (parsed.tab) {
        setActiveTab(parsed.tab);
        setActiveDay("all");
        setSelectedStop(null);
        return true;
      }

      if (parsed.dayId === "all") {
        setActiveTab("itinerary");
        setActiveDay("all");
        setSelectedStop(null);
        return true;
      }

      if (!parsed.dayId) {
        setActiveTab(defaultTabForTrip(matchedTrip));
        setActiveDay("all");
        setSelectedStop(null);
        return true;
      }

      setActiveTab("itinerary");
      const matchedDay = matchedTrip.days.find((d) => d.id === parsed.dayId);
      if (!matchedDay) {
        setActiveDay("all");
        setSelectedStop(null);
        return true;
      }

      setActiveDay(matchedDay.id);
      if (parsed.stopId && matchedDay.stops.some((s) => s.id === parsed.stopId)) {
        setSelectedStop({ dayId: matchedDay.id, stopId: parsed.stopId });
      } else {
        setSelectedStop(null);
      }
      return true;
    },
    [setActiveTripId],
  );

  useEffect(() => {
    if (loading || trips.length === 0 || hashInitializedRef.current) return;
    hashInitializedRef.current = true;
    const matched = applyHash(window.location.hash, trips);
    if (!matched && initial.trips.length === 0) {
      setActiveTab(defaultTabForTrip(trips[0]));
    }
    setHashReady(true);
  }, [loading, trips, applyHash, initial.trips.length]);

  useEffect(() => {
    if (!hashReady) return;
    const handleHashChange = () => {
      applyHash(window.location.hash, trips);
    };
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [hashReady, trips, applyHash]);

  useEffect(() => {
    if (!hashReady || !activeTrip) return;
    try {
      const defaultTab = defaultTabForTrip(activeTrip);
      let nextHash = `#/${encodeURIComponent(activeTrip.id)}`;
      if (activeTab === "itinerary") {
        if (resolvedDay && resolvedStop) {
          nextHash += `/${encodeURIComponent(resolvedDay.id)}/${encodeURIComponent(resolvedStop.id)}`;
        } else if (effectiveActiveDay !== "all") {
          nextHash += `/${encodeURIComponent(effectiveActiveDay)}`;
        } else if (defaultTab !== "itinerary") {
          nextHash += `/tab/itinerary`;
        }
      } else if (activeTab !== defaultTab) {
        nextHash += `/tab/${encodeURIComponent(activeTab)}`;
      }
      if (window.location.hash !== nextHash) {
        window.history.replaceState(null, "", nextHash);
      }
    } catch {
      // Ignore history restrictions in embedded/sandboxed contexts.
    }
  }, [hashReady, activeTrip, activeTab, effectiveActiveDay, resolvedDay, resolvedStop]);

  function handleSelectTrip(tripId: string) {
    const nextTrip = trips.find((t) => t.id === tripId);
    setActiveTripId(tripId);
    setActiveTab(nextTrip ? defaultTabForTrip(nextTrip) : "summary");
    setActiveDay("all");
    setSelectedStop(null);
    setInlineMapStop(null);
    setStopDialog({ open: false });
    setFlightDialog({ open: false });
    setHotelDialogOpen(false);
    setTransportDialog({ open: false });
    setTipDialog({ open: false });
    setTripDialog((prev) => (prev.mode === "edit" ? { ...prev, open: false } : prev));
    setToast(null);
  }

  function handleSelectTab(tab: TripTab) {
    setActiveTab(tab);
    if (tab !== "itinerary") {
      setInlineMapStop(null);
    }
  }

  function handleSelectDay(dayId: string, scrollIntoView = false) {
    setActiveDay(dayId);
    if (dayId !== "all" && resolvedDay && resolvedDay.id !== dayId) {
      setSelectedStop(null);
    }
    setInlineMapStop(null);
    if (scrollIntoView) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      itineraryRef.current?.scrollIntoView({
        behavior: reduced ? "auto" : "smooth",
        block: "start",
      });
    }
  }

  function handleSelectStop(dayId: string, stopId: string) {
    setSelectedStop({ dayId, stopId });
    const isMobile =
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(max-width: 720px)").matches);
    setInlineMapStop((prev) =>
      isMobile && prev?.dayId === dayId && prev?.stopId === stopId
        ? null
        : { dayId, stopId },
    );
  }

  async function handleUnlock(passcode: string) {
    const result = await unlock(passcode);
    if (result.ok) {
      if (pendingUnlockAction === "openChat") {
        setChatOpen(true);
      }
      setPendingUnlockAction(null);
      showToast("편집 모드가 잠금 해제되었습니다.");
    }
    return result;
  }

  async function handleLock() {
    await lock();
    setChatOpen(false);
    showToast("읽기 전용 모드로 잠갔습니다.");
  }

  function handleToggleChat() {
    if (!isEditor) {
      setPendingUnlockAction("openChat");
      setPasscodeOpen(true);
      return;
    }
    setChatOpen((prev) => !prev);
  }

  function handleOpenChatFromFab() {
    if (!isEditor) {
      setPendingUnlockAction("openChat");
      setPasscodeOpen(true);
      return;
    }
    setChatOpen(true);
  }

  async function handleUndo() {
    if (!activeTrip || !canEditTrip) return;
    try {
      const result = await undo(activeTrip.id);
      flashStops(result.touchedStopIds);
      showToast(`‘${result.label}’ 작업을 되돌렸습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "되돌릴 변경 이력이 없습니다.");
    }
  }

  async function handleCreateTrip(values: TripFormValues) {
    const created = await createTrip(values);
    setActiveTab(defaultTabForTrip(created));
    setActiveDay("all");
    setSelectedStop(null);
    setInlineMapStop(null);
    showToast(`‘${created.title}’ 여행을 만들었습니다.`);
  }

  async function handleUpdateTrip(values: TripFormValues) {
    if (!activeTrip || !canEditTrip) return;
    await updateTripMeta(activeTrip.id, values);
    showToast("여행 정보를 저장했습니다.", { canUndo: true });
  }

  async function handleDuplicateTrip() {
    if (!activeTrip) return;
    try {
      const created = await duplicateTrip(activeTrip.id);
      setActiveTab(defaultTabForTrip(created));
      setActiveDay("all");
      setSelectedStop(null);
      setInlineMapStop(null);
      showToast(`‘${created.title}’ 여행으로 복제했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "여행을 복제하지 못했습니다.");
    }
  }

  function requestDeleteTrip() {
    if (!activeTrip || !canEditTrip || trips.length <= 1) return;
    const targetTrip = activeTrip;
    setTripDialog((prev) => ({ ...prev, open: false }));
    setConfirmState({
      title: "여행 삭제",
      message: `‘${targetTrip.title}’ 여행을 삭제할까요? 일정과 AI 대화 내역이 함께 삭제됩니다.`,
      confirmLabel: "삭제",
      onConfirm: async () => {
        const remaining = trips.filter((t) => t.id !== targetTrip.id);
        await deleteTrip(targetTrip.id);
        setActiveTab(remaining[0] ? defaultTabForTrip(remaining[0]) : "summary");
        setActiveDay("all");
        setSelectedStop(null);
        setInlineMapStop(null);
        showToast(`‘${targetTrip.title}’ 여행을 삭제했습니다.`);
      },
    });
  }

  async function handleAddDay() {
    if (!activeTrip || !canEditTrip) return;
    const lastDate = activeTrip.days[activeTrip.days.length - 1]?.date;
    const nextDate =
      lastDate && isIsoDate(lastDate) ? addDays(lastDate, 1) : toIso(new Date());
    try {
      const result = await applyOps(
        activeTrip.id,
        [
          {
            op: "add_day",
            day: {
              id: newId("day"),
              date: nextDate,
              title: `${monthDay(nextDate)} 일정`,
              summary: "",
              travelMode: "walking",
              stops: [],
            },
          },
        ],
        { label: "일자 추가" },
      );
      const createdDay = result.trip.days[result.trip.days.length - 1];
      if (createdDay) setActiveDay(createdDay.id);
      showToast(`${monthDay(nextDate)} 일차를 추가했습니다.`, { canUndo: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "일차를 추가하지 못했습니다.");
    }
  }

  function requestDeleteDay(dayId: string) {
    if (!activeTrip || !canEditTrip) return;
    if (activeTrip.days.length <= 1) {
      showToast("마지막 남은 날짜는 삭제할 수 없습니다.");
      return;
    }
    const dayIndex = activeTrip.days.findIndex((d) => d.id === dayId);
    const day = activeTrip.days[dayIndex];
    if (!day) return;

    setConfirmState({
      title: "일자 삭제",
      message: `${dayIndex + 1}일 (${monthDay(day.date)} ${day.title})을 삭제할까요? 포함된 장소 ${day.stops.length}개도 함께 삭제됩니다.`,
      confirmLabel: "삭제",
      onConfirm: async () => {
        await applyOps(activeTrip.id, [{ op: "delete_day", dayId }], {
          label: `${dayIndex + 1}일 삭제`,
        });
        showToast(`${dayIndex + 1}일 일정을 삭제했습니다.`, { canUndo: true });
      },
    });
  }

  async function handleChangeTravelMode(dayId: string, travelMode: TravelMode) {
    if (!activeTrip || !canEditTrip) return;
    try {
      await applyOps(
        activeTrip.id,
        [{ op: "set_travel_mode", dayId, travelMode }],
        { label: "이동 수단 변경" },
      );
      showToast("이동 수단을 변경했습니다.", { canUndo: true });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "이동 수단을 변경하지 못했습니다.");
    }
  }

  async function handleSaveStop(values: StopFormValues) {
    if (!activeTrip || !canEditTrip || !stopDialog.open) return;

    if (stopDialog.mode === "add") {
      const result = await applyOps(
        activeTrip.id,
        [
          {
            op: "add_stop",
            dayId: stopDialog.dayId,
            stop: { id: newId("stop"), ...values },
          },
        ],
        { label: `${values.name} 추가` },
      );
      flashStops(result.touchedStopIds);
      showToast(`‘${values.name}’ 장소를 추가했습니다.`, { canUndo: true });
      return;
    }

    const result = await applyOps(
      activeTrip.id,
      [
        {
          op: "update_stop",
          dayId: stopDialog.dayId,
          stopId: stopDialog.stop.id,
          patch: values,
        },
      ],
      { label: `${values.name} 수정` },
    );
    flashStops(result.touchedStopIds);
    showToast(`‘${values.name}’ 장소를 수정했습니다.`, { canUndo: true });
  }

  function requestDeleteStop() {
    if (!activeTrip || !canEditTrip || !stopDialog.open || stopDialog.mode !== "edit") return;
    const { dayId, stop } = stopDialog;
    setStopDialog({ open: false });
    setConfirmState({
      title: "장소 삭제",
      message: `‘${stop.name}’ 장소를 일정에서 삭제할까요?`,
      confirmLabel: "삭제",
      onConfirm: async () => {
        await applyOps(
          activeTrip.id,
          [{ op: "delete_stop", dayId, stopId: stop.id }],
          { label: `${stop.name} 삭제` },
        );
        showToast(`‘${stop.name}’ 장소를 삭제했습니다.`, { canUndo: true });
      },
    });
  }

  async function handleMoveStop(direction: "up" | "down") {
    if (!activeTrip || !canEditTrip || !stopDialog.open || stopDialog.mode !== "edit") return;
    const { dayId, stop, stopIndex } = stopDialog;
    const toIndex = direction === "up" ? stopIndex - 1 : stopIndex + 1;
    const result = await applyOps(
      activeTrip.id,
      [{ op: "move_stop", dayId, stopId: stop.id, toIndex }],
      { label: `${stop.name} 순서 이동` },
    );
    flashStops(result.touchedStopIds);
    showToast(`‘${stop.name}’ 순서를 옮겼습니다.`, { canUndo: true });
  }

  async function handleSaveFlight(values: FlightFormValues) {
    if (!activeTrip || !canEditTrip || !flightDialog.open) return;

    if (flightDialog.mode === "add") {
      await applyOps(
        activeTrip.id,
        [{ op: "add_flight", flight: { id: newId("flight"), ...values } }],
        { label: "항공편 추가" },
      );
      showToast("항공편을 추가했습니다.", { canUndo: true });
      return;
    }

    await applyOps(
      activeTrip.id,
      [{ op: "update_flight", flightId: flightDialog.flight.id, patch: values }],
      { label: "항공편 수정" },
    );
    showToast("항공편을 수정했습니다.", { canUndo: true });
  }

  async function handleDeleteFlight() {
    if (!activeTrip || !canEditTrip || !flightDialog.open || flightDialog.mode !== "edit") {
      return;
    }
    await applyOps(
      activeTrip.id,
      [{ op: "delete_flight", flightId: flightDialog.flight.id }],
      { label: "항공편 삭제" },
    );
    showToast("항공편을 삭제했습니다.", { canUndo: true });
  }

  async function handleSaveHotel(values: HotelFormValues) {
    if (!activeTrip || !canEditTrip) return;
    await applyOps(activeTrip.id, [{ op: "set_hotel", patch: values }], {
      label: "숙소 정보 수정",
    });
    showToast("숙소 정보를 수정했습니다.", { canUndo: true });
  }

  async function handleSaveTransport(values: TransportFormValues) {
    if (!activeTrip || !canEditTrip || !transportDialog.open) return;

    if (transportDialog.mode === "add") {
      await applyOps(
        activeTrip.id,
        [{ op: "add_transport", transport: { id: newId("transport"), ...values } }],
        { label: `${values.title} 추가` },
      );
      showToast("이동 · 핵심 정보를 추가했습니다.", { canUndo: true });
      return;
    }

    await applyOps(
      activeTrip.id,
      [
        {
          op: "update_transport",
          transportId: transportDialog.transport.id,
          patch: values,
        },
      ],
      { label: `${values.title} 수정` },
    );
    showToast("이동 · 핵심 정보를 수정했습니다.", { canUndo: true });
  }

  async function handleDeleteTransport() {
    if (
      !activeTrip ||
      !canEditTrip ||
      !transportDialog.open ||
      transportDialog.mode !== "edit"
    ) {
      return;
    }
    await applyOps(
      activeTrip.id,
      [{ op: "delete_transport", transportId: transportDialog.transport.id }],
      { label: `${transportDialog.transport.title} 삭제` },
    );
    showToast("이동 · 핵심 정보를 삭제했습니다.", { canUndo: true });
  }

  async function handleSaveTip(values: TipFormValues) {
    if (!activeTrip || !canEditTrip || !tipDialog.open) return;

    if (tipDialog.mode === "add") {
      await applyOps(
        activeTrip.id,
        [{ op: "add_tip", tip: { id: newId("tip"), ...values } }],
        { label: `${values.title} 팁 추가` },
      );
      showToast("팁을 추가했습니다.", { canUndo: true });
      return;
    }

    await applyOps(
      activeTrip.id,
      [{ op: "update_tip", tipId: tipDialog.tip.id, patch: values }],
      { label: `${values.title} 팁 수정` },
    );
    showToast("팁을 수정했습니다.", { canUndo: true });
  }

  async function handleDeleteTip() {
    if (!activeTrip || !canEditTrip || !tipDialog.open || tipDialog.mode !== "edit") {
      return;
    }
    await applyOps(
      activeTrip.id,
      [{ op: "delete_tip", tipId: tipDialog.tip.id }],
      { label: `${tipDialog.tip.title} 팁 삭제` },
    );
    showToast("팁을 삭제했습니다.", { canUndo: true });
  }

  async function handleToggleChecklistItem(itemId: string) {
    if (!activeTrip) return;
    await toggleChecklistItem(activeTrip.id, itemId);
  }

  async function handleAddChecklistItem(item: Omit<ChecklistItem, "id">) {
    if (!activeTrip || !canEditTrip) return;
    await applyOps(
      activeTrip.id,
      [{ op: "add_checklist_item", item: { id: newId("check"), ...item } }],
      { label: "체크리스트 항목 추가" },
    );
    showToast("체크리스트 항목을 추가했습니다.", { canUndo: true });
  }

  async function handleUpdateChecklistItem(itemId: string, patch: ChecklistItemPatch) {
    if (!activeTrip || !canEditTrip) return;
    await applyOps(
      activeTrip.id,
      [{ op: "update_checklist_item", itemId, patch }],
      { label: "체크리스트 항목 수정" },
    );
    showToast("체크리스트 항목을 수정했습니다.", { canUndo: true });
  }

  async function handleDeleteChecklistItem(itemId: string) {
    if (!activeTrip || !canEditTrip) return;
    await applyOps(
      activeTrip.id,
      [{ op: "delete_checklist_item", itemId }],
      { label: "체크리스트 항목 삭제" },
    );
    showToast("체크리스트 항목을 삭제했습니다.", { canUndo: true });
  }

  async function handleApplyProposal(messageId: string, proposal: PatchProposal) {
    if (!activeTrip || !canEditTrip) return;
    setApplyingProposalId(proposal.id);
    try {
      const result = await applyOps(activeTrip.id, proposal.ops, {
        label: proposal.summary,
        proposalMessageId: messageId,
      });
      chat.markProposalApplied(activeTrip.id, messageId);
      flashStops(result.touchedStopIds);

      const touchedTips = proposal.ops.some(
        (op) => op.op === "add_tip" || op.op === "update_tip" || op.op === "delete_tip",
      );
      const touchedChecklist = proposal.ops.some(
        (op) =>
          op.op === "add_checklist_item" ||
          op.op === "update_checklist_item" ||
          op.op === "delete_checklist_item",
      );
      const touchedSummary = proposal.ops.some(
        (op) =>
          op.op === "set_hotel" ||
          op.op === "set_trip" ||
          op.op === "add_flight" ||
          op.op === "update_flight" ||
          op.op === "delete_flight" ||
          op.op === "add_transport" ||
          op.op === "update_transport" ||
          op.op === "delete_transport",
      );
      const touchedStops =
        result.touchedStopIds.length > 0 ||
        proposal.ops.some(
          (op) =>
            op.op === "add_stop" ||
            op.op === "update_stop" ||
            op.op === "delete_stop" ||
            op.op === "move_stop" ||
            op.op === "add_day" ||
            op.op === "update_day" ||
            op.op === "delete_day" ||
            op.op === "set_travel_mode",
        );

      let noticeBase = "변경 사항을 적용했습니다.";
      if (touchedStops) {
        noticeBase = "AI 제안을 일정에 반영했습니다.";
      } else if (touchedTips && !touchedChecklist && !touchedSummary) {
        noticeBase = "여행 팁에 변경 사항을 적용했습니다.";
      } else if (touchedChecklist && !touchedTips && !touchedSummary) {
        noticeBase = "체크리스트에 변경 사항을 적용했습니다.";
      } else if (touchedSummary && !touchedTips && !touchedChecklist) {
        noticeBase = "여행 요약에 변경 사항을 적용했습니다.";
      }

      const notice =
        result.warnings.length > 0
          ? `${noticeBase.replace(/\.$/, "")} (${result.warnings[0]})`
          : noticeBase;
      showToast(notice, { canUndo: result.applied > 0 });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "일정에 반영하지 못했습니다.");
    } finally {
      setApplyingProposalId(null);
    }
  }

  async function handleClearChat() {
    try {
      await chat.clear();
    } catch (err) {
      if (!(err instanceof ChatUnauthorizedError)) {
        showToast(err instanceof Error ? err.message : "대화 내역을 비우지 못했습니다.");
      }
    }
  }

  async function handleDismissProposal(messageId: string) {
    try {
      await chat.dismissProposal(messageId);
      showToast("제안을 건너뛰었습니다.");
    } catch (err) {
      if (!(err instanceof ChatUnauthorizedError)) {
        showToast(err instanceof Error ? err.message : "제안 상태를 변경하지 못했습니다.");
      }
    }
  }

  async function handleToggleVisited(dayId: string, stopId: string) {
    if (!activeTrip) return;
    try {
      await toggleVisited(activeTrip.id, dayId, stopId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "방문 체크를 저장하지 못했습니다.");
    }
  }

  async function handleConfirmSubmit() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.onConfirm();
      setConfirmState(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "요청을 처리하지 못했습니다.");
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleRetryTrips() {
    clearError();
    setRetryError("");
    setRetrying(true);
    try {
      await refreshTrips();
    } catch (err) {
      setRetryError(
        err instanceof Error ? err.message : "여행 목록을 불러오지 못했습니다.",
      );
    } finally {
      setRetrying(false);
    }
  }

  if (loading || retrying) {
    return <PageSkeleton label="여행 일정을 불러오는 중" showUtilityBar />;
  }

  if (!activeTrip) {
    return (
      <div className="app-shell">
        <div className="empty-state">
          <p>{retryError || tripsError || "표시할 여행 일정이 없습니다."}</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => void handleRetryTrips()}
          >
            다시 불러오기
          </button>
        </div>
      </div>
    );
  }

  const visitedList = getVisited(activeTrip);
  const visitedSet = new Set(visitedList);
  const checklistItems = activeTrip.checklist ?? [];
  const checkedChecklistIds = checklistItems
    .filter((item) => visitedSet.has(checklistCheckedKey(item.id)))
    .map((item) => item.id);
  const checklistProgress = {
    done: checkedChecklistIds.length,
    total: checklistItems.length,
  };
  const stopDialogDayTitle =
    stopDialog.open
      ? activeTrip.days.find((d) => d.id === stopDialog.dayId)?.title
      : undefined;

  return (
    <>
      <div className={`app-shell${effectiveChatOpen ? " chat-open" : ""}`}>
        <TopUtilityBar
          trips={trips}
          activeTripId={activeTrip.id}
          isEditor={isEditor}
          isReadOnlyTrip={isReadOnlyTrip}
          chatOpen={effectiveChatOpen}
          canDelete={trips.length > 1}
          busy={busy}
          onSelectTrip={handleSelectTrip}
          onNewTrip={() => setTripDialog({ open: true, mode: "create" })}
          onEditTrip={() => setTripDialog({ open: true, mode: "edit" })}
          onDuplicateTrip={() => void handleDuplicateTrip()}
          onDeleteTrip={requestDeleteTrip}
          onShareTrip={() => setShareOpen(true)}
          onUndo={() => void handleUndo()}
          onUnlockClick={() => {
            setPendingUnlockAction(null);
            setPasscodeOpen(true);
          }}
          onLockClick={() => void handleLock()}
          onToggleChat={handleToggleChat}
        />

        <TripHeader trip={activeTrip} />

        <TripTabs
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          checklistProgress={checklistProgress}
        />

        {activeTab === "summary" ? (
          <SummaryView
            trip={activeTrip}
            isEditor={canEditTrip}
            checklistDone={checklistProgress.done}
            checklistTotal={checklistProgress.total}
            onAddFlight={() => setFlightDialog({ open: true, mode: "add" })}
            onEditFlight={(flight) =>
              setFlightDialog({ open: true, mode: "edit", flight })
            }
            onEditHotel={() => setHotelDialogOpen(true)}
            onAddTransport={() => setTransportDialog({ open: true, mode: "add" })}
            onEditTransport={(transport) =>
              setTransportDialog({ open: true, mode: "edit", transport })
            }
            onGoTab={handleSelectTab}
          />
        ) : null}

        {activeTab === "itinerary" ? (
          <main className="planner">
            <DayNav
              days={activeTrip.days}
              activeDay={effectiveActiveDay}
              onSelectDay={handleSelectDay}
              isEditor={canEditTrip}
              onAddDay={() => void handleAddDay()}
            />

            <section ref={itineraryRef} className="itinerary" aria-label="세부 일정">
              <div className="section-heading">
                <div>
                  <p className="eyebrow">{LABELS.itineraryEyebrow}</p>
                  <h2>{LABELS.itineraryHeading}</h2>
                </div>
                {effectiveActiveDay !== "all" ? (
                  <div className="section-heading__actions">
                    <button
                      type="button"
                      className="compact-link"
                      onClick={() => handleSelectDay("all")}
                    >
                      전체 보기
                    </button>
                  </div>
                ) : null}
              </div>

              <DayChips
                days={activeTrip.days}
                activeDay={effectiveActiveDay}
                onSelectDay={(dayId) => handleSelectDay(dayId, true)}
              />

              <ItineraryList
                days={activeTrip.days}
                hotel={activeTrip.hotel}
                activeDay={effectiveActiveDay}
                selectedStop={
                  resolvedDay && resolvedStop
                    ? { dayId: resolvedDay.id, stopId: resolvedStop.id }
                    : null
                }
                inlineMapStop={resolvedInlineStop}
                visited={visitedList}
                flashingStopIds={flashingStopIds}
                isEditor={canEditTrip}
                onSelectStop={handleSelectStop}
                onCloseInlineMap={() => setInlineMapStop(null)}
                onToggleVisited={(dayId, stopId) => void handleToggleVisited(dayId, stopId)}
                onAddStop={(dayId) => setStopDialog({ open: true, mode: "add", dayId })}
                onEditStop={(dayId, stop, stopIndex, totalStops) =>
                  setStopDialog({
                    open: true,
                    mode: "edit",
                    dayId,
                    stop,
                    stopIndex,
                    totalStops,
                  })
                }
                onChangeTravelMode={(dayId, mode) => void handleChangeTravelMode(dayId, mode)}
                onDeleteDay={requestDeleteDay}
              />
            </section>

            <MapPanel
              hotel={activeTrip.hotel}
              day={resolvedDay}
              stop={resolvedStop}
            />
          </main>
        ) : null}

        {activeTab === "tips" ? (
          <TipsView
            tips={activeTrip.tips ?? []}
            isEditor={canEditTrip}
            onAddTip={() => setTipDialog({ open: true, mode: "add" })}
            onEditTip={(tip) => setTipDialog({ open: true, mode: "edit", tip })}
          />
        ) : null}

        {activeTab === "checklist" ? (
          <ChecklistView
            items={checklistItems}
            checkedIds={checkedChecklistIds}
            isEditor={canEditTrip}
            isSyncedToDb={isEditor}
            onToggleItem={handleToggleChecklistItem}
            onAddItem={canEditTrip ? handleAddChecklistItem : undefined}
            onUpdateItem={canEditTrip ? handleUpdateChecklistItem : undefined}
            onDeleteItem={canEditTrip ? handleDeleteChecklistItem : undefined}
          />
        ) : null}
      </div>

      <ChatPanel
        open={effectiveChatOpen}
        trip={activeTrip}
        readOnly={isReadOnlyTrip}
        messages={chat.messages}
        loading={chat.loading}
        streaming={chat.streaming}
        streamingMessageId={chat.streamingMessageId}
        applyingProposalId={applyingProposalId}
        error={chat.error}
        onOpen={handleOpenChatFromFab}
        onClose={() => setChatOpen(false)}
        onSend={chat.sendMessage}
        onStop={chat.stopStreaming}
        onClear={handleClearChat}
        onApplyProposal={handleApplyProposal}
        onDismissProposal={handleDismissProposal}
        onUndo={canEditTrip && canUndo && !busy ? handleUndo : undefined}
      />

      <PasscodeModal
        open={passcodeOpen}
        onClose={() => {
          setPasscodeOpen(false);
          setPendingUnlockAction(null);
        }}
        onUnlock={handleUnlock}
      />

      <TripDialog
        open={tripDialog.open}
        mode={tripDialog.mode}
        trip={tripDialog.mode === "edit" ? activeTrip : null}
        canDelete={trips.length > 1}
        busy={busy}
        onClose={() => setTripDialog((prev) => ({ ...prev, open: false }))}
        onCreate={handleCreateTrip}
        onUpdate={handleUpdateTrip}
        onDelete={requestDeleteTrip}
      />

      <StopDialog
        open={stopDialog.open}
        mode={stopDialog.open ? stopDialog.mode : "add"}
        dayTitle={stopDialogDayTitle}
        stop={stopDialog.open && stopDialog.mode === "edit" ? stopDialog.stop : null}
        stopIndex={stopDialog.open && stopDialog.mode === "edit" ? stopDialog.stopIndex : undefined}
        totalStops={stopDialog.open && stopDialog.mode === "edit" ? stopDialog.totalStops : undefined}
        busy={busy}
        onClose={() => setStopDialog({ open: false })}
        onSave={handleSaveStop}
        onDelete={stopDialog.open && stopDialog.mode === "edit" ? requestDeleteStop : undefined}
        onMove={stopDialog.open && stopDialog.mode === "edit" ? handleMoveStop : undefined}
      />

      <FlightDialog
        open={flightDialog.open}
        mode={flightDialog.open ? flightDialog.mode : "add"}
        flight={flightDialog.open && flightDialog.mode === "edit" ? flightDialog.flight : null}
        busy={busy}
        onClose={() => setFlightDialog({ open: false })}
        onSave={handleSaveFlight}
        onDelete={
          flightDialog.open && flightDialog.mode === "edit" ? handleDeleteFlight : undefined
        }
      />

      <HotelDialog
        open={hotelDialogOpen}
        hotel={activeTrip.hotel}
        busy={busy}
        onClose={() => setHotelDialogOpen(false)}
        onSave={handleSaveHotel}
      />

      <TransportDialog
        open={transportDialog.open}
        mode={transportDialog.open ? transportDialog.mode : "add"}
        transport={
          transportDialog.open && transportDialog.mode === "edit"
            ? transportDialog.transport
            : null
        }
        busy={busy}
        onClose={() => setTransportDialog({ open: false })}
        onSave={handleSaveTransport}
        onDelete={
          transportDialog.open && transportDialog.mode === "edit"
            ? handleDeleteTransport
            : undefined
        }
      />

      <TipDialog
        open={tipDialog.open}
        mode={tipDialog.open ? tipDialog.mode : "add"}
        tip={tipDialog.open && tipDialog.mode === "edit" ? tipDialog.tip : null}
        busy={busy}
        onClose={() => setTipDialog({ open: false })}
        onSave={handleSaveTip}
        onDelete={tipDialog.open && tipDialog.mode === "edit" ? handleDeleteTip : undefined}
      />

      <ShareModal
        open={shareOpen}
        tripId={activeTrip.id}
        tripTitle={tripDisplayTitle(activeTrip)}
        onClose={() => setShareOpen(false)}
      />

      <Modal
        open={Boolean(confirmState)}
        title={confirmState?.title || "확인"}
        size="sm"
        onClose={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        footer={
          <div className="modal-footer__end">
            <button
              type="button"
              className="btn btn--ghost"
              disabled={confirmBusy}
              onClick={() => setConfirmState(null)}
            >
              취소
            </button>
            <button
              type="button"
              className="btn btn--danger"
              disabled={confirmBusy}
              onClick={() => void handleConfirmSubmit()}
            >
              {confirmBusy ? "처리 중..." : confirmState?.confirmLabel || "확인"}
            </button>
          </div>
        }
      >
        <p style={{ margin: 0 }}>{confirmState?.message}</p>
      </Modal>

      {toast ? (
        <div className="toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          {toast.canUndo && canEditTrip && canUndo ? (
            <button
              type="button"
              className="toast__action"
              disabled={busy}
              onClick={() => {
                setToast(null);
                void handleUndo();
              }}
            >
              되돌리기
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
