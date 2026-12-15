"use client";

import { useEffect, useRef } from "react";
import { CARTO_TILE_URLS, type DayRouteModel } from "@/lib/dayRoute";

export type DayRouteMapCanvasProps = {
  model: DayRouteModel;
  selectedStopId?: string | null;
  focusStopId?: string | null;
  fitTrigger?: number;
  variant?: "panel" | "inline-day" | "inline-stop" | "modal";
  onSelectStop: (dayId: string, stopId: string) => void;
};

type LeafletModule = typeof import("leaflet");

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readColorScheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  return document.documentElement.dataset.colorMode === "dark" ? "dark" : "light";
}

function readAccentStroke(container: HTMLElement): string {
  const styles = getComputedStyle(container);
  return styles.getPropertyValue("--accent").trim() || styles.getPropertyValue("--ink").trim() || "currentColor";
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

const HOTEL_PIN_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/></svg>';

/** Interactive Leaflet Day route canvas with theme-synced tiles, numbered pins, and hotel anchor. */
export function DayRouteMapCanvas({
  model,
  selectedStopId = null,
  focusStopId = null,
  fitTrigger = 0,
  variant = "panel",
  onSelectStop,
}: DayRouteMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<LeafletModule | null>(null);
  const mapRef = useRef<import("leaflet").Map | null>(null);
  const tileRef = useRef<import("leaflet").TileLayer | null>(null);
  const layerGroupRef = useRef<import("leaflet").LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectStop);
  onSelectRef.current = onSelectStop;

  const modelRef = useRef(model);
  modelRef.current = model;
  const focusStopIdRef = useRef(focusStopId);
  focusStopIdRef.current = focusStopId;

  const lastFittedKeyRef = useRef<string>("");
  const lastPanKeyRef = useRef<string>("");

  function fitToModel(L: LeafletModule, map: import("leaflet").Map, current: DayRouteModel, animate: boolean) {
    const activeFocusStopId = focusStopIdRef.current;
    if (activeFocusStopId) {
      const target = current.pins.find((p) => p.stopId === activeFocusStopId);
      if (target) {
        map.setView([target.lat, target.lng], 15, { animate: false });
        return;
      }
    }
    if (current.fitPoints.length === 1) {
      map.setView(current.fitPoints[0], 15, { animate: false });
      return;
    }
    if (current.fitPoints.length > 1) {
      const bounds = L.latLngBounds(current.fitPoints);
      map.fitBounds(bounds, {
        padding: [36, 36],
        maxZoom: 16,
        animate: animate && !prefersReducedMotion(),
      });
    }
  }

  function renderLayers(L: LeafletModule, map: import("leaflet").Map, group: import("leaflet").LayerGroup) {
    const current = modelRef.current;
    const container = containerRef.current;
    group.clearLayers();

    if (current.polyline.length >= 2 && container) {
      L.polyline(current.polyline, {
        color: readAccentStroke(container),
        weight: 3.5,
        opacity: 0.85,
        lineJoin: "round",
        lineCap: "round",
      }).addTo(group);
    }

    if (current.hotelPin) {
      const hotelIcon = L.divIcon({
        className: "route-map__hotel-wrap",
        html: `<span class="route-map__hotel-pin" title="${escapeHtml(current.hotelPin.name)}">${HOTEL_PIN_SVG}</span>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      L.marker([current.hotelPin.lat, current.hotelPin.lng], {
        icon: hotelIcon,
        zIndexOffset: -50,
        keyboard: false,
      })
        .bindTooltip(escapeHtml(current.hotelPin.name), { direction: "top", offset: [0, -14] })
        .addTo(group);
    }

    current.pins.forEach((pin) => {
      const classes = [
        "route-map__pin",
        pin.isActive && "is-active",
        pin.isVisited && "is-visited",
        pin.isDimmed && "is-dimmed",
      ]
        .filter(Boolean)
        .join(" ");

      const pinIcon = L.divIcon({
        className: "route-map__pin-wrap",
        html: `<button type="button" class="${classes}" aria-label="${pin.order}번 ${escapeHtml(pin.name)}">${pin.order}</button>`,
        iconSize: [28, 28],
        iconAnchor: [14 - pin.offset[0], 14 - pin.offset[1]],
      });

      const marker = L.marker([pin.lat, pin.lng], {
        icon: pinIcon,
        zIndexOffset: pin.isActive ? 500 : pin.isDimmed ? -10 : 100 + pin.order,
        keyboard: false,
      });

      const label = pin.time ? `${pin.order}. ${pin.time} ${pin.name}` : `${pin.order}. ${pin.name}`;
      marker.bindTooltip(escapeHtml(label), { direction: "top", offset: [pin.offset[0], -14 + pin.offset[1]] });

      marker.on("click", () => {
        if (current.dayId) {
          onSelectRef.current(current.dayId, pin.stopId);
        }
      });

      marker.addTo(group);
    });
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;

    void import("leaflet").then((mod) => {
      if (cancelled || !containerRef.current) return;
      const L = (mod.default ?? mod) as LeafletModule;
      leafletRef.current = L;

      const map = L.map(containerRef.current, {
        zoomControl: true,
        attributionControl: true,
        scrollWheelZoom: variant === "modal",
      });
      mapRef.current = map;

      const scheme = readColorScheme();
      const tileLayer = L.tileLayer(CARTO_TILE_URLS[scheme], {
        attribution: CARTO_TILE_URLS.attribution,
        maxZoom: 20,
        subdomains: "abcd",
      }).addTo(map);
      tileRef.current = tileLayer;

      const group = L.layerGroup().addTo(map);
      layerGroupRef.current = group;

      renderLayers(L, map, group);
      const current = modelRef.current;
      const fitKey = `${current.dayId ?? "none"}:${current.fitPoints.map((p) => p.join(",")).join(";")}:${focusStopIdRef.current ?? ""}`;
      lastFittedKeyRef.current = fitKey;
      fitToModel(L, map, current, false);

      mutationObserver = new MutationObserver(() => {
        const nextScheme = readColorScheme();
        tileRef.current?.setUrl(CARTO_TILE_URLS[nextScheme]);
        if (leafletRef.current && mapRef.current && layerGroupRef.current) {
          renderLayers(leafletRef.current, mapRef.current, layerGroupRef.current);
        }
      });
      mutationObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-color-mode", "data-theme"],
      });

      if (typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          map.invalidateSize({ animate: false });
        });
        resizeObserver.observe(containerRef.current);
      }
    });

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
      tileRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!L || !map || !group) return;

    renderLayers(L, map, group);

    const fitKey = `${model.dayId ?? "none"}:${model.fitPoints.map((p) => p.join(",")).join(";")}:${focusStopId ?? ""}`;
    if (fitKey !== lastFittedKeyRef.current) {
      lastFittedKeyRef.current = fitKey;
      fitToModel(L, map, model, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, focusStopId]);

  useEffect(() => {
    if (!fitTrigger) return;
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;
    fitToModel(L, map, modelRef.current, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitTrigger]);

  useEffect(() => {
    if (!selectedStopId || focusStopId) return;
    const map = mapRef.current;
    if (!map) return;
    const panKey = `${model.dayId ?? ""}:${selectedStopId}`;
    if (panKey === lastPanKeyRef.current) return;
    lastPanKeyRef.current = panKey;
    const activePin = model.pins.find((p) => p.stopId === selectedStopId);
    if (!activePin) return;
    const bounds = map.getBounds();
    if (!bounds.contains([activePin.lat, activePin.lng])) {
      map.panTo([activePin.lat, activePin.lng], { animate: !prefersReducedMotion() });
    }
  }, [model, selectedStopId, focusStopId]);

  return (
    <div
      ref={containerRef}
      className={`route-map__canvas is-${variant}`}
      role="region"
      aria-label="일차 루트 지도"
    />
  );
}
