"use client";
/** 홈 화면: 장소 입력 → 경로 비교(카드 + 지도). */
import { useState } from "react";
import CompareBar, { type CompareEntry } from "@/components/CompareBar";
import MapView, { type CreateAdapter } from "@/components/MapView";
import OptionButtons from "@/components/OptionButtons";
import RouteForm, { type Locate } from "@/components/RouteForm";
import { DEFAULT_OPTION, type RouteOptionId } from "@/lib/routeOptions";
import type { PlaceFetcher } from "@/lib/usePlaceSearch";
import { keysFor, useRouteCompare, type RoutesFetcher } from "@/lib/useRouteCompare";
import type { Provider, RouteResult } from "@/lib/types";

export interface RouteCompareAppProps {
  placeFetcher?: PlaceFetcher;
  routesFetcher?: RoutesFetcher;
  locate?: Locate;
  createAdapter?: CreateAdapter;
}

export default function RouteCompareApp({ placeFetcher, routesFetcher, locate, createAdapter }: RouteCompareAppProps) {
  const { state, compare, loadOption, reset } = useRouteCompare(routesFetcher);
  const [option, setOption] = useState<RouteOptionId>(DEFAULT_OPTION);
  const [highlight, setHighlight] = useState<Provider | null>(null);

  const entries: CompareEntry[] = keysFor(option).map((key) => ({
    provider: key.split(":")[0] as Provider,
    result: state.results[key],
    error: state.errors[key],
    loading: Boolean(state.pending[key]),
  }));
  const shown = entries.map((e) => e.result).filter((r): r is RouteResult => Boolean(r));

  const result = state.trip ? (
    <div className="flex flex-col gap-3">
      <CompareBar entries={entries} highlight={highlight} onHighlight={setHighlight} />
      <MapView
        className="h-[45vh] min-h-64 max-h-[640px] md:h-[55vh]"
        routes={shown}
        highlight={highlight}
        origin={[state.trip.origin.lng, state.trip.origin.lat]}
        destination={[state.trip.destination.lng, state.trip.destination.lat]}
        createAdapter={createAdapter}
      />
      <OptionButtons
        selected={option}
        loading={(id) => keysFor(id).some((k) => state.pending[k])}
        onSelect={(id) => {
          setOption(id);
          setHighlight(null);
          loadOption(id);
        }}
      />
      <p className="px-1 text-xs text-[#9ca3af]">API 기준 경로라 앱의 추천 경로와 다를 수 있어요</p>
    </div>
  ) : undefined;

  return (
    <RouteForm
      fetcher={placeFetcher}
      locate={locate}
      result={result}
      onPlacesChange={() => {
        reset();
        setHighlight(null);
      }}
      onCompare={(origin, destination) => {
        setOption(DEFAULT_OPTION);
        setHighlight(null);
        compare({ origin, destination });
      }}
    />
  );
}
