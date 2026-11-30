"use client";
/** 경로별 주유소 목록. 기본: 전체(가격순 / 가까운 순), TOP: 경로별 최저가 몇 곳 가격순. */
import { useState } from "react";
import { BEST_STYLE } from "@/components/station/StationLayer";
import ShowMoreButton, { LIST_PAGE } from "@/components/common/ShowMoreButton";
import { PROVIDER_COLORS } from "@/lib/shared/config";
import { PROVIDER_LABEL, formatWon } from "@/lib/route/routeFormat";
import { FUEL_LABEL, TOP_N, alongLabel, priceOf, sortStations, type StationSort, type StationViewMode } from "@/lib/station/stationView";
import type { FuelType, Provider, RouteStations } from "@/lib/shared/types";
import { shortStationName } from "@/lib/station/stationName";

export interface StationSheetProps {
  routes: RouteStations[];
  fuel: FuelType;
  /** 기본(전체) / 최저가 TOP. 없으면 기본 */
  mode?: StationViewMode;
  cheapest: Partial<Record<Provider, string[]>>;
  /** 경로별 최저가 몇 곳 (TOP 보기 목록) */
  topIds?: Partial<Record<Provider, string[]>>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function StationSheet({ routes, fuel, mode = "all", cheapest, topIds = {}, selectedId, onSelect }: StationSheetProps) {
  const [tab, setTab] = useState<Provider>(routes[0]?.provider ?? "naver");
  const [sort, setSort] = useState<StationSort>("price");
  const [expanded, setExpanded] = useState(false);
  const current = routes.find((r) => r.provider === tab) ?? routes[0];
  if (!current) return null;
  const top = mode === "top";
  const topOf = (r: RouteStations) =>
    (topIds[r.provider] ?? []).map((id) => r.stations.find((s) => s.id === id)).filter((s): s is NonNullable<typeof s> => Boolean(s));
  const list = top ? topOf(current) : sortStations(current.stations, sort, fuel);
  const shown = expanded ? list : list.slice(0, LIST_PAGE);
  const countOf = (r: RouteStations) => (top ? topOf(r).length : r.stations.length);

  // 가는 길 최저가 요약 (경로별 1곳)
  const best = routes
    .map((r) => ({ provider: r.provider, station: r.stations.find((s) => cheapest[r.provider]?.[0] === s.id) }))
    .filter((b): b is { provider: Provider; station: NonNullable<typeof b.station> } => Boolean(b.station));

  return (
    <section aria-label="경로별 주유소" className="rounded-2xl border border-[#e5e7eb] bg-white">
      {best.length > 0 && (
        <div className="flex flex-col gap-1 border-b border-[#f3f4f6] p-3" aria-label="가는 길 최저가">
          <p className="text-xs font-semibold text-[#4b5563]">가는 길 최저가 ({FUEL_LABEL[fuel]})</p>
          {best.map(({ provider, station }) => (
            <button
              key={provider}
              type="button"
              onClick={() => onSelect(station.id)}
              className="flex items-center gap-2 rounded-lg py-1 text-left"
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: PROVIDER_COLORS[provider] }} aria-hidden />
              <span className="shrink-0 text-xs text-[#4b5563]">{PROVIDER_LABEL[provider]}</span>
              <span className="min-w-0 flex-1 truncate text-sm">
                {shortStationName(station.name, station.brand)} <span className="text-xs text-[#9ca3af]">{alongLabel(station.distAlongRouteM)}</span>
              </span>
              <span className="shrink-0 text-sm font-extrabold text-[#111827] tabular-nums">{formatWon(priceOf(station, fuel) ?? 0)}</span>
            </button>
          ))}
        </div>
      )}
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
                {PROVIDER_LABEL[r.provider]} {countOf(r)}
              </button>
            ))}
          </div>
        ) : (
          <p className="px-2 text-sm font-semibold">
            {PROVIDER_LABEL[current.provider]} 경로 {top ? "최저가" : `주유소 ${current.stations.length}`}
          </p>
        )}
        {top ? (
          <p className="ml-auto px-2 text-xs text-[#9ca3af]">{FUEL_LABEL[fuel]} 싼 순</p>
        ) : (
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
        )}
      </div>
      {top && list.length > 0 && <p className="border-b border-[#f3f4f6] px-4 py-1.5 text-[11px] text-[#9ca3af]">경로마다 가장 싼 {TOP_N}곳만 보여줘요</p>}
      {list.length === 0 ? (
        <p className="p-4 text-center text-sm text-[#4b5563]">
          {top && current.stations.length > 0 ? `${FUEL_LABEL[fuel]} 가격이 있는 주유소가 없어요` : "가는 길에 들를 주유소가 없어요"}
        </p>
      ) : (
        <ul>
          {shown.map((s, i) => {
            const price = priceOf(s, fuel);
            const cheap = cheapest[current.provider]?.includes(s.id);
            return (
              <li key={s.id} className="border-b border-[#f3f4f6] last:border-b-0">
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={selectedId === s.id || undefined}
                  className={`flex w-full items-center gap-3 border-l-4 px-4 py-2.5 text-left ${cheap ? "" : selectedId === s.id ? "border-transparent bg-[#f3f4f6]" : "border-transparent"}`}
                  style={cheap ? { backgroundColor: BEST_STYLE.row, borderLeftColor: BEST_STYLE.accent } : undefined}
                >
                  {top && (
                    <span className={`w-5 shrink-0 text-center text-sm font-bold tabular-nums ${cheap ? "text-[#111827]" : "text-[#6b7280]"}`} aria-label={`${i + 1}위`}>
                      {i + 1}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${cheap ? "font-bold" : "font-medium"}`}>{shortStationName(s.name, s.brand)}</span>
                    <span className="block text-xs text-[#4b5563]">
                      {s.brand} · {alongLabel(s.distAlongRouteM)}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className={`tabular-nums ${cheap ? "text-lg font-extrabold" : "text-sm font-semibold"}`}>{price !== undefined ? formatWon(price) : "-"}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > LIST_PAGE && <ShowMoreButton rest={list.length - LIST_PAGE} expanded={expanded} onToggle={() => setExpanded((e) => !e)} />}
    </section>
  );
}
