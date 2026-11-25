"use client";
/** 경로별 주유소 목록 (가격순 / 가까운 순). */
import { useState } from "react";
import { PROVIDER_COLORS } from "@/lib/config";
import { PROVIDER_LABEL, formatWon } from "@/lib/routeFormat";
import { alongLabel, priceOf, sortStations, type StationSort } from "@/lib/stationView";
import type { FuelType, Provider, RouteStations } from "@/lib/types";

const PAGE = 5;

export interface StationSheetProps {
  routes: RouteStations[];
  fuel: FuelType;
  cheapest: Partial<Record<Provider, string[]>>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function StationSheet({ routes, fuel, cheapest, selectedId, onSelect }: StationSheetProps) {
  const [tab, setTab] = useState<Provider>(routes[0]?.provider ?? "naver");
  const [sort, setSort] = useState<StationSort>("price");
  const [expanded, setExpanded] = useState(false);
  const current = routes.find((r) => r.provider === tab) ?? routes[0];
  if (!current) return null;
  const list = sortStations(current.stations, sort, fuel);
  const shown = expanded ? list : list.slice(0, PAGE);

  return (
    <section aria-label="경로별 주유소" className="rounded-2xl border border-[#e5e7eb] bg-white">
      <div className="flex items-center gap-1 border-b border-[#f3f4f6] p-2">
        {routes.length > 1 ? (
          <div role="tablist" className="flex gap-1">
            {routes.map((r) => (
              <button
                key={r.provider}
                type="button"
                role="tab"
                aria-selected={r.provider === current.provider}
                onClick={() => {
                  setTab(r.provider);
                  setExpanded(false);
                }}
                className="flex h-8 items-center gap-1.5 rounded-full px-3 text-sm"
                style={r.provider === current.provider ? { backgroundColor: PROVIDER_COLORS[r.provider], color: "#fff", fontWeight: 600 } : { color: "#4b5563" }}
              >
                {PROVIDER_LABEL[r.provider]} {r.stations.length}
              </button>
            ))}
          </div>
        ) : (
          <p className="px-2 text-sm font-semibold">
            {PROVIDER_LABEL[current.provider]} 경로 주유소 {current.stations.length}
          </p>
        )}
        <div className="ml-auto flex text-xs">
          {(["price", "distance"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={sort === s}
              onClick={() => setSort(s)}
              className={`h-8 rounded-full px-2.5 ${sort === s ? "font-semibold text-[#111827]" : "text-[#9ca3af]"}`}
            >
              {s === "price" ? "가격순" : "가까운 순"}
            </button>
          ))}
        </div>
      </div>
      {list.length === 0 ? (
        <p className="p-4 text-center text-sm text-[#4b5563]">경로 500m 안에 주유소가 없어요</p>
      ) : (
        <ul>
          {shown.map((s) => {
            const price = priceOf(s, fuel);
            const cheap = cheapest[current.provider]?.includes(s.id);
            return (
              <li key={s.id} className="border-b border-[#f3f4f6] last:border-b-0">
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={selectedId === s.id || undefined}
                  className={`flex w-full items-center gap-3 px-4 py-2.5 text-left ${selectedId === s.id ? "bg-[#f3f4f6]" : ""}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{s.name}</span>
                    <span className="block text-xs text-[#4b5563]">
                      {s.brand} · {alongLabel(s.distAlongRouteM)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    {cheap && <span className="rounded bg-[#fef3c7] px-1.5 text-[11px] font-semibold text-[#92400e]">최저가</span>}
                    <span className="text-sm font-semibold tabular-nums">{price !== undefined ? formatWon(price) : "-"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > PAGE && (
        <button type="button" onClick={() => setExpanded((e) => !e)} className="w-full border-t border-[#f3f4f6] py-2.5 text-sm text-[#4b5563]">
          {expanded ? "접기" : `${list.length - PAGE}곳 더 보기`}
        </button>
      )}
    </section>
  );
}
