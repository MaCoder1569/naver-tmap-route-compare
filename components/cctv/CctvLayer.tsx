"use client";
/** CCTV 아이콘을 지도에 올린다 (MapAdapter 만 사용). 경로 색 구분 없이 한 가지 모양 */
import { useEffect, useRef } from "react";
import type { MapAdapter } from "@/components/map/MapAdapter";
import type { Cctv } from "@/lib/shared/types";

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const cameraSvg = (size: number, color: string) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="#fff" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ` +
  `style="filter:drop-shadow(0 0 1px #fff) drop-shadow(0 0 1px #fff)">` +
  `<path d="M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3z"/><path d="m16 11 5-3v8l-5-3z"/></svg>`;

/**
 * 배경 없이 연한 회색 카메라 아이콘만 (2026-12-08 사용자: "아이콘만, 좀 더 연하게"). 누른 것만 진하게·크게.
 * 누르기 쉽게 바깥 칸은 아이콘보다 크게 둔다(투명).
 */
export function cctvMarkerHtml(c: Cctv, selected: boolean): string {
  const box = selected ? 34 : 28;
  const icon = selected ? cameraSvg(26, "#4b5563") : cameraSvg(20, "#9ca3af");
  return (
    `<div data-cctv="${esc(c.id)}" style="transform:translate(-50%,-50%);width:${box}px;height:${box}px;` +
    `display:flex;align-items:center;justify-content:center;cursor:pointer">${icon}</div>`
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
