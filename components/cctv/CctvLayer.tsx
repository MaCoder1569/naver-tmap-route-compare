"use client";
/**
 * CCTV 아이콘을 지도에 올린다 (MapAdapter 만 사용). 경로 색 구분 없이 한 가지 모양.
 * 2026-12-09 사용자: 네이버지도 앱처럼 박스 없는 작은 회색 카메라, 듬성듬성(줌에 따라), 막히는 구간은 전부 (visibleCctvs)
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { MapAdapter } from "@/components/map/MapAdapter";
import { congestedCctvIds, visibleCctvs } from "@/lib/cctv/cctvView";
import type { Cctv, RouteResult } from "@/lib/shared/types";

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** 흰 테두리를 두른 채운 카메라 (배경 상자 없음) */
const cameraSvg = (size: number, fill: string) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${fill}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" paint-order="stroke">` +
  `<path d="M2.5 7.5A1.5 1.5 0 0 1 4 6h10a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 14 18H4a1.5 1.5 0 0 1-1.5-1.5z"/>` +
  `<path d="m15.5 10.5 6-3.5v10l-6-3.5z"/></svg>`;

export function cctvMarkerHtml(c: Cctv, selected: boolean): string {
  // 누르기 쉽게 겉 상자는 28px 로 두고 아이콘만 작게
  const icon = selected ? 26 : 17;
  return (
    `<div data-cctv="${esc(c.id)}" style="transform:translate(-50%,-50%);width:28px;height:28px;` +
    `display:flex;align-items:center;justify-content:center;cursor:pointer;filter:drop-shadow(0 0 1px rgba(0,0,0,.35))">` +
    `${cameraSvg(icon, selected ? "#111827" : "#8b95a1")}</div>`
  );
}

export interface CctvLayerProps {
  adapter: MapAdapter;
  cctvs: Cctv[];
  /** 지도에 보이는 경로 (막히는 구간 판정) */
  routes: Pick<RouteResult, "provider" | "path" | "traffic">[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function CctvLayer({ adapter, cctvs, routes, selectedId, onSelect }: CctvLayerProps) {
  // 소수 줌(GL)에서 자주 다시 그리지 않게 정수로 반올림
  const [zoom, setZoom] = useState(() => Math.round(adapter.getZoom()));
  useEffect(() => adapter.onZoomChange((z) => setZoom(Math.round(z))), [adapter]);
  const congested = useMemo(() => congestedCctvIds(cctvs, routes), [cctvs, routes]);
  const visible = useMemo(() => visibleCctvs(cctvs, { zoom, congested, selectedId }), [cctvs, zoom, congested, selectedId]);
  const drawn = useRef(new Set<string>());
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });

  useEffect(() => {
    const next = new Set<string>();
    for (const c of visible) {
      const id = `cctv:${c.id}`;
      const selected = c.id === selectedId;
      adapter.addMarker(id, c.position, {
        html: cctvMarkerHtml(c, selected),
        anchor: [0, 0],
        // 출발·도착 핀(400)과 주유소 말풍선(500~900) 아래, 선택하면 맨 위로
        zIndex: selected ? 950 : 300,
        title: c.name,
        onClick: () => select.current(c.id),
      });
      next.add(id);
    }
    for (const id of drawn.current) if (!next.has(id)) adapter.removeMarker(id);
    drawn.current = next;
  }, [adapter, visible, selectedId]);

  useEffect(
    () => () => {
      for (const id of drawn.current) adapter.removeMarker(id);
      drawn.current.clear();
    },
    [adapter],
  );

  return null;
}
