"use client";
/** CCTV 아이콘을 지도에 올린다 (MapAdapter 만 사용). 경로 색 구분 없이 한 가지 모양 */
import { useEffect, useRef } from "react";
import type { MapAdapter } from "@/components/map/MapAdapter";
import type { Cctv } from "@/lib/shared/types";

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CAMERA_SVG =
  `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">` +
  `<path d="M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3z"/><path d="m16 11 5-3v8l-5-3z"/></svg>`;

export function cctvMarkerHtml(c: Cctv, selected: boolean): string {
  const size = selected ? 34 : 26;
  return (
    `<div data-cctv="${esc(c.id)}" style="transform:translate(-50%,-50%);width:${size}px;height:${size}px;box-sizing:border-box;` +
    `display:flex;align-items:center;justify-content:center;border-radius:8px;background:${selected ? "#111827" : "#374151"};` +
    `border:2px solid ${selected ? "#facc15" : "#fff"};box-shadow:0 1px 4px rgba(0,0,0,.35);cursor:pointer">${CAMERA_SVG}</div>`
  );
}

export interface CctvLayerProps {
  adapter: MapAdapter;
  cctvs: Cctv[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function CctvLayer({ adapter, cctvs, selectedId, onSelect }: CctvLayerProps) {
  const drawn = useRef(new Set<string>());
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });

  useEffect(() => {
    const next = new Set<string>();
    for (const c of cctvs) {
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
  }, [adapter, cctvs, selectedId]);

  useEffect(
    () => () => {
      for (const id of drawn.current) adapter.removeMarker(id);
      drawn.current.clear();
    },
    [adapter],
  );

  return null;
}
