"use client";
/** 주유소 마커와 팝업을 지도에 올린다 (MapAdapter 만 사용). */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { MapAdapter } from "@/components/map/MapAdapter";
import StationPopup from "@/components/StationPopup";
import { PROVIDER_COLORS } from "@/lib/config";
import { priceOf, visibleAtZoom, type StationItem } from "@/lib/stationView";
import type { FuelType, Provider } from "@/lib/types";

export function markerHtml(item: StationItem, fuel: FuelType, cheapest: boolean, selected: boolean): string {
  const [first, second] = item.providers;
  const color = PROVIDER_COLORS[first];
  const price = priceOf(item.station, fuel);
  const text = price !== undefined ? price.toLocaleString("ko-KR") : "⛽";
  const ring = second ? `box-shadow:0 0 0 2px ${PROVIDER_COLORS[second]},0 1px 3px rgba(0,0,0,.3);` : "box-shadow:0 1px 3px rgba(0,0,0,.3);";
  const bg = cheapest ? color : "#fff";
  const fg = cheapest ? "#fff" : "#111827";
  const scale = selected ? "scale(1.15)" : "scale(1)";
  return (
    `<div data-station="${item.station.id}" style="transform:translate(-50%,-100%) ${scale};transform-origin:50% 100%;margin-top:-4px;` +
    `display:flex;align-items:center;gap:2px;white-space:nowrap;padding:2px 6px;border-radius:8px;border:2px solid ${color};` +
    `background:${bg};color:${fg};font:600 11px/1.3 system-ui,sans-serif;${ring}">` +
    `${cheapest ? "최저 " : ""}${text}</div>`
  );
}

export interface StationLayerProps {
  adapter: MapAdapter | null;
  items: StationItem[];
  fuel: FuelType;
  fetchedAt?: string;
  /** 경로별 최저가 1곳 */
  cheapest: Partial<Record<Provider, string[]>>;
  /** 경로별 최저가 3곳 (낮은 줌) */
  cheapest3: Partial<Record<Provider, string[]>>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  renderActions?: (item: StationItem) => ReactNode;
}

export default function StationLayer({ adapter, items, fuel, fetchedAt, cheapest, cheapest3, selectedId, onSelect, renderActions }: StationLayerProps) {
  const [popupEl] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const [zoom, setZoom] = useState(() => adapter?.getZoom() ?? 14);
  const drawn = useRef(new Set<string>());

  useEffect(() => {
    if (!adapter) return;
    return adapter.onZoomChange(setZoom);
  }, [adapter]);

  const cheapestSet = new Set(Object.values(cheapest).flat());
  const visible = visibleAtZoom(items, zoom, cheapest3);
  const key = visible.map((i) => i.station.id).join(",") + `|${fuel}|${selectedId}|${[...cheapestSet].join(",")}`;

  useEffect(() => {
    if (!adapter) return;
    const next = new Set<string>();
    for (const item of visible) {
      const id = `station:${item.station.id}`;
      const isCheap = cheapestSet.has(item.station.id);
      adapter.addMarker(id, [item.station.lng, item.station.lat], {
        html: markerHtml(item, fuel, isCheap, item.station.id === selectedId),
        anchor: [0, 0],
        zIndex: item.station.id === selectedId ? 900 : isCheap ? 600 : 500,
        title: item.station.name,
        onClick: () => onSelect(item.station.id),
      });
      next.add(id);
    }
    for (const id of drawn.current) if (!next.has(id)) adapter.removeMarker(id);
    drawn.current = next;
    // key 가 visible·선택·최저가 변화를 모두 담는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, key]);

  // 레이어가 사라지면 마커 정리
  useEffect(
    () => () => {
      if (!adapter) return;
      for (const id of drawn.current) adapter.removeMarker(id);
      drawn.current.clear();
      adapter.closePopup();
    },
    [adapter],
  );

  const selected = items.find((i) => i.station.id === selectedId) ?? null;
  useEffect(() => {
    if (!adapter || !popupEl) return;
    if (selected) adapter.openPopup([selected.station.lng, selected.station.lat], popupEl);
    else adapter.closePopup();
  }, [adapter, popupEl, selected]);

  if (!popupEl || !selected) return null;
  return createPortal(
    <StationPopup
      item={selected}
      fuel={fuel}
      fetchedAt={fetchedAt}
      cheapestFor={selected.providers.filter((p) => cheapest[p]?.includes(selected.station.id))}
      onClose={() => onSelect(null)}
      actions={renderActions?.(selected)}
    />,
    popupEl,
  );
}
