"use client";
/** 주유소 보기 "주변": 반경 5km 최저가 목록. 1등은 배경·큰 글씨·"최저가"로 강조 (2026-11-26 사용자). */
import { useState } from "react";
import { BEST_STYLE } from "@/components/station/StationLayer";
import ShowMoreButton, { LIST_PAGE } from "@/components/common/ShowMoreButton";
import { formatWon } from "@/lib/route/routeFormat";
import { FUEL_LABEL, distLabel } from "@/lib/station/stationView";
import type { NearbyResponse } from "@/lib/station/nearbyService";
import { shortStationName } from "@/lib/station/stationName";

export type NearbySource = "here" | "origin";
export const NEARBY_SOURCE_LABEL: Record<NearbySource, string> = { here: "현재 위치", origin: "출발지" };

export interface NearbySheetProps {
  data: NearbyResponse;
  source: NearbySource;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function NearbySheet({ data, source, selectedId, onSelect }: NearbySheetProps) {
  const { stations, fuel, radiusM } = data;
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? stations : stations.slice(0, LIST_PAGE);
  return (
    <section aria-label="주변 주유소" className="overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">
      <div className="flex items-center gap-1 border-b border-[#f3f4f6] px-4 py-2.5">
        <p className="text-sm font-semibold">
          📍 {NEARBY_SOURCE_LABEL[source]} 주변 {radiusM / 1000}km
        </p>
        <p className="ml-auto text-xs text-[#9ca3af]">{FUEL_LABEL[fuel]} 싼 순</p>
      </div>
      {stations.length === 0 ? (
        <p className="p-4 text-center text-sm text-[#4b5563]">반경 {radiusM / 1000}km 안에 {FUEL_LABEL[fuel]} 주유소가 없어요</p>
      ) : (
        <ul>
          {shown.map((s, i) => {
            const best = i === 0;
            const selected = selectedId === s.id;
            return (
              <li key={s.id} className="border-b border-[#f3f4f6] last:border-b-0">
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={selected || undefined}
                  className={`flex w-full items-center gap-3 border-l-4 px-4 py-2.5 text-left ${best ? "" : selected ? "border-transparent bg-[#f3f4f6]" : "border-transparent"}`}
                  style={best ? { backgroundColor: BEST_STYLE.row, borderLeftColor: BEST_STYLE.accent } : undefined}
                >
                  <span className={`w-5 shrink-0 text-center text-sm font-bold tabular-nums ${best ? "text-[#111827]" : "text-[#6b7280]"}`} aria-label={`${i + 1}위`}>
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${best ? "font-bold" : "font-medium"}`}>{shortStationName(s.name, s.brand)}</span>
                    <span className="block text-xs text-[#4b5563]">
                      {s.brand} · {distLabel(s.distM)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className={`tabular-nums ${best ? "text-lg font-extrabold text-[#111827]" : "text-sm font-semibold"}`}>{formatWon(s.price)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {stations.length > LIST_PAGE && <ShowMoreButton rest={stations.length - LIST_PAGE} expanded={expanded} onToggle={() => setExpanded((e) => !e)} />}
    </section>
  );
}
