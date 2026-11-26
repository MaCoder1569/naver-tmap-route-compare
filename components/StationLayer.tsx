"use client";
/** 주유소 마커와 팝업을 지도에 올린다 (MapAdapter 만 사용). */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { MapAdapter } from "@/components/map/MapAdapter";
import StationPopup from "@/components/StationPopup";
import { BRAND_BADGE, PROVIDER_COLORS } from "@/lib/config";
import { FUEL_SHORT, mapStations, priceOf, type StationItem, type StationViewMode } from "@/lib/stationView";
import type { FuelType, Provider } from "@/lib/types";

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** TMAP 처럼 "[상표] 경 1,798" 말풍선. 경로별 1등에는 빨간 "최저" 탭 */
export function markerHtml(item: StationItem, fuel: FuelType, cheapest: boolean, selected: boolean): string {
  const [first, second] = item.providers;
  const color = PROVIDER_COLORS[first];
  const price = priceOf(item.station, fuel);
  const badge = BRAND_BADGE[item.station.brand] ?? { text: esc(item.station.brand.slice(0, 1) || "⛽"), color: "#9ca3af" };
  const ring = second ? `box-shadow:0 0 0 2px ${PROVIDER_COLORS[second]},0 1px 4px rgba(0,0,0,.3);` : "box-shadow:0 1px 4px rgba(0,0,0,.3);";
  const tab = cheapest
    ? `<span style="margin-left:10px;padding:1px 7px;border-radius:6px 6px 0 0;background:#ef4444;color:#fff;font:700 11px/1.4 system-ui,sans-serif">최저</span>`
    : "";
  return (
    `<div data-station="${esc(item.station.id)}" style="transform:translate(-50%,-100%) scale(${selected ? 1.12 : 1});transform-origin:50% 100%;` +
    `margin-top:-4px;display:flex;flex-direction:column;align-items:flex-start;white-space:nowrap">` +
    tab +
    `<div style="display:flex;align-items:center;gap:4px;padding:3px 8px 3px 3px;border-radius:999px;background:#fff;border:2px solid ${color};${ring}">` +
    `<span style="display:flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 3px;box-sizing:border-box;border-radius:999px;` +
    `background:${badge.color};color:#fff;font:800 9px/1 system-ui,sans-serif">${badge.text}</span>` +
    `<span style="font:700 13px/1.2 system-ui,sans-serif;color:#111827">${FUEL_SHORT[fuel]}</span>` +
    `<span style="font:800 13px/1.2 system-ui,sans-serif;color:${cheapest ? "#e11d48" : "#111827"}">${price !== undefined ? price.toLocaleString("ko-KR") : "-"}</span>` +
    `</div></div>`
  );
}

export interface StationLayerProps {
  adapter: MapAdapter | null;
  items: StationItem[];
  fuel: FuelType;
  fetchedAt?: string;
  /** 경로별 최저가 1곳 */
  cheapest: Partial<Record<Provider, string[]>>;
  /** 기본(전체) / 최저가 TOP */
  mode: StationViewMode;
  /** 경로별 최저가 몇 곳 (TOP 보기에서 지도에 올림) */
  topIds: Partial<Record<Provider, string[]>>;
  /** 구간별 보기에서 뭉친 주유소를 하나로 볼 거리 (m) */
  clusterRadiusM: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  renderActions?: (item: StationItem) => ReactNode;
}

export default function StationLayer({ adapter, items, fuel, fetchedAt, cheapest, mode, topIds, clusterRadiusM, selectedId, onSelect, renderActions }: StationLayerProps) {
  const [popupEl] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const drawn = useRef(new Set<string>());

  const cheapestSet = new Set(Object.values(cheapest).flat());
  const visible = mapStations(items, mode, topIds, selectedId, { fuel, radiusM: clusterRadiusM });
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
        zIndex: item.station.id === selectedId ? 900 : isCheap ? 700 : 500,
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
