"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ChatWorkspace } from "@/components/ChatWorkspace";
import { ChecklistView } from "@/components/ChecklistView";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DayNav } from "@/components/DayNav";
import { DayRouteModal } from "@/components/DayRouteModal";
import { ItineraryList } from "@/components/ItineraryList";
import { MapPanel } from "@/components/MapPanel";
import { PageSkeleton } from "@/components/PageSkeleton";
import { PasscodeModal } from "@/components/PasscodeModal";
import { ShareModal } from "@/components/ShareModal";
import { StopDialog } from "@/components/StopDialog";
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
import { ToastHost } from "@/components/ToastHost";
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
import { hasCoords } from "@/lib/dayRoute";
import {
  buildStopEditOps,
  buildStopSaveGeocodePlan,
  requestGeocodeBatch,
  requestGeocodeBatchDetailed,
  type StopFormValues,
} from "@/lib/stopOrder";
import { LABELS } from "@/lib/labels";
import type {
  ChecklistItem,
  ChecklistItemPatch,
  FlightLeg,
  OpInput,
  Stop,
  StopPatch,
  TransportInfo,
  TravelMode,
  Trip,
  TripTab,
  TripTip,
} from "@/lib/types";
import { useChatPanelWidth } from "@/lib/useChatPanelWidth";
import {
  checklistCheckedKey,
  type InitialTripsState,
  useTrips,
} from "@/lib/useTrips";

type ActiveEditDialog =
  | { kind: "trip"; mode: "create" | "edit" }
  | { kind: "stop"; mode: "add"; dayId: string }
  | { kind: "stop"; mode: "edit"; dayId: string; stop: Stop }
  | { kind: "flight"; mode: "add" }
  | { kind: "flight"; mode: "edit"; flight: FlightLeg }
  | { kind: "hotel" }
  | { kind: "transport"; mode: "add" }
  | { kind: "transport"; mode: "edit"; transport: TransportInfo }
  | { kind: "tip"; mode: "add" }
  | { kind: "tip"; mode: "edit"; tip: TripTip }
  | null;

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
  undoVersion?: number;
  tripId?: string;
} | null;

export function HomeClient({ initial }: { initial: InitialTripsState }) {
  const {
    trips,
    activeTrip,
    setActiveTripId,
    isEditor,
    editorAccess,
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
    applyProposal,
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
  const [routeModalDayId, setRouteModalDayId] = useState<string | null>(null);
  const [geocodingDayId, setGeocodingDayId] = useState<string | null>(null);
  const [flashingStopIds, setFlashingStopIds] = useState<string[]>([]);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatUndoBlocked, setChatUndoBlocked] = useState(false);
  const chatPanelWidth = useChatPanelWidth();
  const [passcodeOpen, setPasscodeOpen] = useState(false);
  const [pendingUnlockAction, setPendingUnlockAction] = useState<"openChat" | null>(null);
  const [activeDialog, setActiveDialog] = useState<ActiveEditDialog>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);
  const [hashReady, setHashReady] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const hashInitializedRef = useRef(false);
  const itineraryRef = useRef<HTMLElement>(null);
  const flashTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);
  const activeTripIdRef = useRef<string | undefined>(undefined);
  activeTripIdRef.current = activeTrip?.id;

  const showToast = useCallback(
    (message: string, options?: { canUndo?: boolean; undoVersion?: number; tripId?: string }) => {
      toastSeqRef.current += 1;
      setToast({ id: toastSeqRef.current, message, tripId: activeTripIdRef.current, ...options });
    },
    [],
  );

  const handleChatUnauthorized = useCallback((expected: AbortSignal) => {
    if (markUnauthorized(expected)) {
      showToast("편집 세션이 만료되었습니다. 다시 잠금 해제해 주세요.");
    }
  }, [markUnauthorized, showToast]);

  const flashStops = useCallback((stopIds: string[]) => {
    if (stopIds.length === 0) return;
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setFlashingStopIds(stopIds);
    flashTimerRef.current = window.setTimeout(() => {
      setFlashingStopIds([]);
    }, 1800);
  }, []);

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
      setActiveDialog((prev) =>
        prev?.kind === "trip" && prev.mode === "create" ? prev : null,
      );
    }
  }, [canEditTrip]);


  useEffect(() => {
    return () => {
      if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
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
      setRouteModalDayId(null);
      setGeocodingDayId(null);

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
    setRouteModalDayId(null);
    setGeocodingDayId(null);
    setActiveDialog((prev) =>
      prev?.kind === "trip" && prev.mode === "create" ? prev : null,
    );
    setToast(null);
  }

  function handleSelectTab(tab: TripTab) {
    setActiveTab(tab);
    if (tab !== "itinerary") {
      setInlineMapStop(null);
      setRouteModalDayId(null);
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

  function handleSelectStopFromMap(dayId: string, stopId: string) {
    setSelectedStop({ dayId, stopId });
    if (typeof window !== "undefined") {
      const el = document.getElementById(`stop-${stopId}`);
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el?.scrollIntoView?.({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    }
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
    try {
      if (!(await lock())) return;
      setChatOpen(false);
      showToast("읽기 전용 모드로 잠갔습니다.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "읽기 전용 모드로 잠그지 못했습니다.");
    }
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

  async function handleUndo(expectedVersion?: number) {
    if (!activeTrip || !canEditTrip || busy || chatUndoBlocked) return;
    const tripId = activeTrip.id;
    try {
      const result = await undo(tripId, expectedVersion);
      if (activeTripIdRef.current !== tripId) return;
      flashStops(result.touchedStopIds);
      showToast(`‘${result.label}’ 작업을 되돌렸습니다.`);
    } catch (err) {
      if (activeTripIdRef.current !== tripId || (err instanceof DOMException && err.name === "AbortError")) return;
      showToast(err instanceof Error ? err.message : "되돌릴 변경 이력이 없습니다.");
    }
  }

  async function handleCreateTrip(values: TripFormValues) {
    const created = await createTrip(values);
    setActiveTab(defaultTabForTrip(created));
    setActiveDay("all");
    setSelectedStop(null);
    setInlineMapStop(null);
    setRouteModalDayId(null);
    setGeocodingDayId(null);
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
      setRouteModalDayId(null);
      setGeocodingDayId(null);
      showToast(`‘${created.title}’ 여행으로 복제했습니다.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "여행을 복제하지 못했습니다.");
    }
  }

  function requestDeleteTrip() {
    if (!activeTrip || !canEditTrip || trips.length <= 1) return;
    const targetTrip = activeTrip;
    setActiveDialog(null);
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
        setRouteModalDayId(null);
        setGeocodingDayId(null);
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

  async function handleReorderStop(dayId: string, stopId: string, toIndex: number) {
    if (!activeTrip || !canEditTrip || busy) return;
    const day = activeTrip.days.find((day) => day.id === dayId);
    const stop = day?.stops.find((stop) => stop.id === stopId);
    if (!day || !stop || !Number.isInteger(toIndex)) return;
    if (toIndex < 0 || toIndex >= day.stops.length || day.stops[toIndex].id === stopId) return;
    const tripId = activeTrip.id;
    try {
      await applyOps(tripId, [{ op: "move_stop", dayId, stopId, toIndex }], {
        label: `${stop.name} 순서 이동`, optimisticMove: true,
      });
      showToast(`‘${stop.name}’ 순서를 옮겼습니다.`, { canUndo: true, tripId });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "장소 순서를 변경하지 못했습니다.", { tripId });
    }
  }

  async function handleSaveStop(values: StopFormValues, toIndex?: number) {
    if (!activeTrip || !canEditTrip || activeDialog?.kind !== "stop") return;
    if (activeDialog.mode === "edit" && !stopDialogDay) {
      throw new Error("수정할 장소를 찾을 수 없습니다.");
    }
    const tripId = activeTrip.id;

    const plan = buildStopSaveGeocodePlan({
      mode: activeDialog.mode,
      original: activeDialog.mode === "edit" ? activeDialog.stop : null,
      values,
      destination: activeTrip.destination,
    });
    const geocoded =
      plan.shouldGeocode && plan.item ? await requestGeocodeBatch([plan.item]) : [];
    if (activeTripIdRef.current !== tripId) return;
    const hit = geocoded[0];

    if (activeDialog.mode === "add") {
      const stopInput =
        hit && hit.lat !== null && hit.lng !== null
          ? { ...values, lat: hit.lat, lng: hit.lng }
          : values;
      const result = await applyOps(
        tripId,
        [
          {
            op: "add_stop",
            dayId: activeDialog.dayId,
            stop: stopInput,
          },
        ],
        { label: `${values.name} 추가` },
      );
      if (activeTripIdRef.current !== tripId) return;
      flashStops(result.touchedStopIds);
      showToast(`‘${values.name}’ 장소를 추가했습니다.`, { canUndo: true, tripId });
      return;
    }

    if (!stopDialogDay) throw new Error("수정할 장소를 찾을 수 없습니다.");
    const ops = buildStopEditOps(stopDialogDay, activeDialog.stop, values, toIndex);
    if (plan.shouldGeocode) {
      const coordPatch: Pick<StopPatch, "lat" | "lng"> | null =
        hit && hit.lat !== null && hit.lng !== null
          ? { lat: hit.lat, lng: hit.lng }
          : plan.queryChanged
            ? { lat: null, lng: null }
            : null;
      if (coordPatch) {
        const updateOp = ops.find(
          (op): op is Extract<OpInput, { op: "update_stop" }> => op.op === "update_stop",
        );
        if (updateOp) {
          Object.assign(updateOp.patch, coordPatch);
        } else {
          ops.unshift({
            op: "update_stop",
            dayId: stopDialogDay.id,
            stopId: activeDialog.stop.id,
            patch: coordPatch,
          });
        }
      }
    }
    if (!ops.length) return;
    const movedOnly = ops[0].op === "move_stop";
    const result = await applyOps(tripId, ops, {
      label: movedOnly ? `${values.name} 순서 이동` : `${values.name} 수정`,
    });
    if (activeTripIdRef.current !== tripId) return;
    flashStops(result.touchedStopIds);
    showToast(
      movedOnly ? `‘${values.name}’ 순서를 옮겼습니다.` : `‘${values.name}’ 장소를 수정했습니다.`,
      { canUndo: true, tripId },
    );
  }

  async function handleBackfillDayCoords(dayId: string) {
    if (!activeTrip || !canEditTrip || geocodingDayId) return;
    const tripId = activeTrip.id;
    const day = activeTrip.days.find((d) => d.id === dayId);
    if (!day) return;

    const items: Array<{ id: string; query: string; destination?: string }> = [];
    for (const stop of day.stops) {
      if (!hasCoords(stop) && (stop.query || stop.name)) {
        items.push({ id: stop.id, query: stop.query || stop.name, destination: activeTrip.destination });
      }
    }
    if (!hasCoords(activeTrip.hotel) && (activeTrip.hotel.query || activeTrip.hotel.name)) {
      items.push({
        id: "__hotel__",
        query: activeTrip.hotel.query || activeTrip.hotel.name,
        destination: activeTrip.destination,
      });
    }
    if (items.length === 0) return;

    setGeocodingDayId(dayId);
    try {
      const batch = await requestGeocodeBatchDetailed(items);
      if (activeTripIdRef.current !== tripId) return;
      if (!batch.ok) {
        if (batch.status === 401) {
          markUnauthorized();
          showToast("편집 세션이 만료되었습니다. 다시 잠금 해제해 주세요.");
        } else {
          showToast(batch.error || "장소 위치를 찾지 못했습니다.", { tripId });
        }
        return;
      }
      const ops: OpInput[] = [];
      for (const res of batch.results) {
        if (res.lat === null || res.lng === null) continue;
        if (res.id === "__hotel__") {
          ops.push({ op: "set_hotel", patch: { lat: res.lat, lng: res.lng } });
        } else {
          ops.push({ op: "update_stop", dayId, stopId: res.id, patch: { lat: res.lat, lng: res.lng } });
        }
      }
      if (ops.length === 0) {
        showToast("새로운 위치를 찾지 못했습니다.", { tripId });
        return;
      }
      const result = await applyOps(tripId, ops, { label: "장소 위치 찾기" });
      if (activeTripIdRef.current !== tripId) return;
      flashStops(result.touchedStopIds);
      showToast(`${ops.length}곳의 위치를 찾았습니다.`, { canUndo: true, tripId });
    } catch (err) {
      if (activeTripIdRef.current === tripId) {
        showToast(err instanceof Error ? err.message : "위치 정보를 저장하지 못했습니다.", { tripId });
      }
    } finally {
      if (activeTripIdRef.current === tripId) {
        setGeocodingDayId((curr) => (curr === dayId ? null : curr));
      }
    }
  }

  function requestDeleteStop() {
    if (
      !activeTrip ||
      !canEditTrip ||
      activeDialog?.kind !== "stop" ||
      activeDialog.mode !== "edit"
    ) {
      return;
    }
    const { dayId, stop } = activeDialog;
    setActiveDialog(null);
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

  async function handleSaveFlight(values: FlightFormValues) {
    if (!activeTrip || !canEditTrip || activeDialog?.kind !== "flight") return;

    if (activeDialog.mode === "add") {
      await applyOps(
        activeTrip.id,
        [{ op: "add_flight", flight: values }],
        { label: "항공편 추가" },
      );
      showToast("항공편을 추가했습니다.", { canUndo: true });
      return;
    }

    await applyOps(
      activeTrip.id,
      [{ op: "update_flight", flightId: activeDialog.flight.id, patch: values }],
      { label: "항공편 수정" },
    );
    showToast("항공편을 수정했습니다.", { canUndo: true });
  }

  async function handleDeleteFlight() {
    if (
      !activeTrip ||
      !canEditTrip ||
      activeDialog?.kind !== "flight" ||
      activeDialog.mode !== "edit"
    ) {
      return;
    }
    await applyOps(
      activeTrip.id,
      [{ op: "delete_flight", flightId: activeDialog.flight.id }],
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
    if (!activeTrip || !canEditTrip || activeDialog?.kind !== "transport") return;

    if (activeDialog.mode === "add") {
      await applyOps(
        activeTrip.id,
        [{ op: "add_transport", transport: values }],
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
          transportId: activeDialog.transport.id,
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
      activeDialog?.kind !== "transport" ||
      activeDialog.mode !== "edit"
    ) {
      return;
    }
    await applyOps(
      activeTrip.id,
      [{ op: "delete_transport", transportId: activeDialog.transport.id }],
      { label: `${activeDialog.transport.title} 삭제` },
    );
    showToast("이동 · 핵심 정보를 삭제했습니다.", { canUndo: true });
  }

  async function handleSaveTip(values: TipFormValues) {
    if (!activeTrip || !canEditTrip || activeDialog?.kind !== "tip") return;

    if (activeDialog.mode === "add") {
      await applyOps(
        activeTrip.id,
        [{ op: "add_tip", tip: values }],
        { label: `${values.title} 팁 추가` },
      );
      showToast("팁을 추가했습니다.", { canUndo: true });
      return;
    }

    await applyOps(
      activeTrip.id,
      [{ op: "update_tip", tipId: activeDialog.tip.id, patch: values }],
      { label: `${values.title} 팁 수정` },
    );
    showToast("팁을 수정했습니다.", { canUndo: true });
  }

  async function handleDeleteTip() {
    if (
      !activeTrip ||
      !canEditTrip ||
      activeDialog?.kind !== "tip" ||
      activeDialog.mode !== "edit"
    ) {
      return;
    }
    await applyOps(
      activeTrip.id,
      [{ op: "delete_tip", tipId: activeDialog.tip.id }],
      { label: `${activeDialog.tip.title} 팁 삭제` },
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
      [{ op: "add_checklist_item", item }],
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
  const stopDialogDay =
    activeDialog?.kind === "stop"
      ? activeTrip.days.find((d) => d.id === activeDialog.dayId)
      : undefined;

  const chatWidthStyle = {
    "--chat-panel-width": `${chatPanelWidth.width}px`,
  } as CSSProperties;

  return (
    <>
      <div
        className={`app-shell${effectiveChatOpen ? " chat-open" : ""}`}
        style={chatWidthStyle}
      >
        <TopUtilityBar
          trips={trips}
          activeTripId={activeTrip.id}
          isEditor={isEditor}
          isReadOnlyTrip={isReadOnlyTrip}
          chatOpen={effectiveChatOpen}
          canDelete={trips.length > 1}
          busy={busy}
          onSelectTrip={handleSelectTrip}
          onNewTrip={() => setActiveDialog({ kind: "trip", mode: "create" })}
          onEditTrip={() => setActiveDialog({ kind: "trip", mode: "edit" })}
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
            onAddFlight={() => setActiveDialog({ kind: "flight", mode: "add" })}
            onEditFlight={(flight) =>
              setActiveDialog({ kind: "flight", mode: "edit", flight })
            }
            onEditHotel={() => setActiveDialog({ kind: "hotel" })}
            onAddTransport={() => setActiveDialog({ kind: "transport", mode: "add" })}
            onEditTransport={(transport) =>
              setActiveDialog({ kind: "transport", mode: "edit", transport })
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
                geocodingDayId={geocodingDayId}
                onReorderStop={handleReorderStop}
                reorderDisabled={busy}
                onSelectStop={handleSelectStop}
                onCloseInlineMap={() => setInlineMapStop(null)}
                onToggleVisited={(dayId, stopId) => void handleToggleVisited(dayId, stopId)}
                onAddStop={(dayId) => setActiveDialog({ kind: "stop", mode: "add", dayId })}
                onEditStop={(dayId, stop) =>
                  setActiveDialog({ kind: "stop", mode: "edit", dayId, stop })
                }
                onChangeTravelMode={(dayId, mode) => void handleChangeTravelMode(dayId, mode)}
                onDeleteDay={requestDeleteDay}
                onBackfillDayCoords={(dayId) => void handleBackfillDayCoords(dayId)}
                onExpandDayRoute={(dayId) => setRouteModalDayId(dayId)}
              />
            </section>

            <MapPanel
              days={activeTrip.days}
              hotel={activeTrip.hotel}
              activeDay={effectiveActiveDay}
              day={resolvedDay}
              stop={resolvedStop}
              visited={visitedList}
              isEditor={canEditTrip}
              geocodingDayId={geocodingDayId}
              onSelectStop={handleSelectStopFromMap}
              onBackfillDayCoords={(dayId) => void handleBackfillDayCoords(dayId)}
              onExpandMap={(dayId) => setRouteModalDayId(dayId)}
            />
          </main>
        ) : null}

        {activeTab === "tips" ? (
          <TipsView
            tips={activeTrip.tips ?? []}
            isEditor={canEditTrip}
            onAddTip={() => setActiveDialog({ kind: "tip", mode: "add" })}
            onEditTip={(tip) => setActiveDialog({ kind: "tip", mode: "edit", tip })}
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

      <ChatWorkspace
        open={effectiveChatOpen}
        trip={activeTrip}
        layout={{
          width: chatPanelWidth.width,
          minWidth: chatPanelWidth.bounds.min,
          maxWidth: chatPanelWidth.bounds.max,
          resizable: chatPanelWidth.bounds.resizable,
          isResizing: chatPanelWidth.isResizing,
          resizeHandleProps: chatPanelWidth.resizeHandleProps,
        }}
        controls={{
          editorAccess,
          open: handleOpenChatFromFab,
          close: () => setChatOpen(false),
          onUnauthorized: handleChatUnauthorized,
        }}
        itinerary={{ busy, canUndo, applyProposal, undo: handleUndo, onUndoBlockedChange: setChatUndoBlocked }}
        feedback={{ notify: showToast, flashStops }}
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
        open={activeDialog?.kind === "trip"}
        mode={activeDialog?.kind === "trip" ? activeDialog.mode : "create"}
        trip={
          activeDialog?.kind === "trip" && activeDialog.mode === "edit" ? activeTrip : null
        }
        canDelete={trips.length > 1}
        busy={busy}
        onClose={() => setActiveDialog(null)}
        onCreate={handleCreateTrip}
        onUpdate={handleUpdateTrip}
        onDelete={requestDeleteTrip}
      />

      <StopDialog
        open={activeDialog?.kind === "stop"}
        mode={activeDialog?.kind === "stop" ? activeDialog.mode : "add"}
        dayTitle={stopDialogDay?.title}
        dayStops={stopDialogDay?.stops}
        stop={activeDialog?.kind === "stop" && activeDialog.mode === "edit" ? activeDialog.stop : null}
        busy={busy}
        onClose={() => setActiveDialog(null)}
        onSave={handleSaveStop}
        onDelete={
          activeDialog?.kind === "stop" && activeDialog.mode === "edit"
            ? requestDeleteStop
            : undefined
        }
      />

      <FlightDialog
        open={activeDialog?.kind === "flight"}
        mode={activeDialog?.kind === "flight" ? activeDialog.mode : "add"}
        flight={
          activeDialog?.kind === "flight" && activeDialog.mode === "edit"
            ? activeDialog.flight
            : null
        }
        busy={busy}
        onClose={() => setActiveDialog(null)}
        onSave={handleSaveFlight}
        onDelete={
          activeDialog?.kind === "flight" && activeDialog.mode === "edit"
            ? handleDeleteFlight
            : undefined
        }
      />

      <HotelDialog
        open={activeDialog?.kind === "hotel"}
        hotel={activeTrip.hotel}
        busy={busy}
        onClose={() => setActiveDialog(null)}
        onSave={handleSaveHotel}
      />

      <TransportDialog
        open={activeDialog?.kind === "transport"}
        mode={activeDialog?.kind === "transport" ? activeDialog.mode : "add"}
        transport={
          activeDialog?.kind === "transport" && activeDialog.mode === "edit"
            ? activeDialog.transport
            : null
        }
        busy={busy}
        onClose={() => setActiveDialog(null)}
        onSave={handleSaveTransport}
        onDelete={
          activeDialog?.kind === "transport" && activeDialog.mode === "edit"
            ? handleDeleteTransport
            : undefined
        }
      />

      <TipDialog
        open={activeDialog?.kind === "tip"}
        mode={activeDialog?.kind === "tip" ? activeDialog.mode : "add"}
        tip={activeDialog?.kind === "tip" && activeDialog.mode === "edit" ? activeDialog.tip : null}
        busy={busy}
        onClose={() => setActiveDialog(null)}
        onSave={handleSaveTip}
        onDelete={
          activeDialog?.kind === "tip" && activeDialog.mode === "edit"
            ? handleDeleteTip
            : undefined
        }
      />

      <ShareModal
        open={shareOpen}
        tripId={activeTrip.id}
        tripTitle={tripDisplayTitle(activeTrip)}
        onClose={() => setShareOpen(false)}
      />

      <DayRouteModal
        open={Boolean(routeModalDayId)}
        days={activeTrip.days}
        hotel={activeTrip.hotel}
        focusedDayId={routeModalDayId}
        selectedStopId={resolvedStop?.id ?? null}
        visited={visitedList}
        isEditor={canEditTrip}
        geocodingDayId={geocodingDayId}
        onClose={() => setRouteModalDayId(null)}
        onSelectFocusedDay={(dayId) => setRouteModalDayId(dayId)}
        onSelectStop={handleSelectStopFromMap}
        onBackfillDayCoords={(dayId) => void handleBackfillDayCoords(dayId)}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || "확인"}
        message={confirmState?.message || ""}
        confirmLabel={confirmState?.confirmLabel || "확인"}
        busy={confirmBusy}
        onClose={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
        onConfirm={handleConfirmSubmit}
      />

      <ToastHost
        toast={toast}
        showUndo={Boolean(
          toast?.canUndo &&
            toast.tripId === activeTrip?.id &&
            canEditTrip &&
            canUndo &&
            (toast.undoVersion === undefined || toast.undoVersion === activeTrip.version),
        )}
        undoDisabled={busy || chatUndoBlocked}
        onUndo={() => void handleUndo(toast?.undoVersion)}
        onDismiss={() => setToast(null)}
      />
    </>
  );
}
