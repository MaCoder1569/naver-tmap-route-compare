"use client";
/** 홈 화면: 장소 입력 → 경로 비교(카드 + 지도) → 옵션 전환 → 주유소. */
import { useCallback, useMemo, useRef, useState } from "react";
import AppLinks, { type OpenApp } from "@/components/AppLinks";
import CompareBar, { type CompareEntry } from "@/components/CompareBar";
import FuelToggle from "@/components/FuelToggle";
import MapErrorBoundary from "@/components/map/MapErrorBoundary";
import MapView, { type CreateAdapter } from "@/components/MapView";
import NationalAvgBar from "@/components/NationalAvgBar";
import type { MapAdapter } from "@/components/map/MapAdapter";
import OptionButtons from "@/components/OptionButtons";
import SectionBoundary from "@/components/SectionBoundary";
import RouteForm, { CURRENT_LOCATION_ID, type Locate } from "@/components/RouteForm";
import StationLayer from "@/components/StationLayer";
import StationSheet from "@/components/StationSheet";
import StationViewToggle from "@/components/StationViewToggle";
import type { RouteLink } from "@/lib/deeplink";
import { DEFAULT_OPTION, type RouteOptionId } from "@/lib/routeOptions";
import { DEFAULT_FUEL, TOP_N, cheapestIds, clusterRadiusM, mergeStations, type StationViewMode } from "@/lib/stationView";
import type { FuelType, LngLat, Provider, RouteResult } from "@/lib/types";
import type { PlaceFetcher } from "@/lib/usePlaceSearch";
import { keysFor, useRouteCompare, type RoutesFetcher } from "@/lib/useRouteCompare";
import { useNationalAvg, type AvgPriceFetcher } from "@/lib/useNationalAvg";
import { useStations, type StationsFetcher } from "@/lib/useStations";

export interface RouteCompareAppProps {
  placeFetcher?: PlaceFetcher;
  routesFetcher?: RoutesFetcher;
  stationsFetcher?: StationsFetcher;
  avgFetcher?: AvgPriceFetcher;
  locate?: Locate;
  createAdapter?: CreateAdapter;
  openApp?: OpenApp;
}

export default function RouteCompareApp({ placeFetcher, routesFetcher, stationsFetcher, avgFetcher, locate, createAdapter, openApp }: RouteCompareAppProps) {
  const { state, compare, loadOption, reset } = useRouteCompare(routesFetcher);
  const stations = useStations(stationsFetcher);
  const avg = useNationalAvg(avgFetcher);
  const [option, setOption] = useState<RouteOptionId>(DEFAULT_OPTION);
  const [highlight, setHighlight] = useState<Provider | null>(null);
  const [fuel, setFuel] = useState<FuelType>(DEFAULT_FUEL);
  const [stationView, setStationView] = useState<StationViewMode>("top");
  const [selectedStation, setSelectedStation] = useState<string | null>(null);
  const [adapter, setAdapter] = useState<MapAdapter | null>(null);
  const mapBox = useRef<HTMLDivElement>(null);

  const entries: CompareEntry[] = keysFor(option).map((key) => ({
    provider: key.split(":")[0] as Provider,
    result: state.results[key],
    error: state.errors[key],
    loading: Boolean(state.pending[key]),
  }));
  const { results, trip } = state;
  // 렌더마다 새 배열이 생기면 지도가 매번 다시 그려지므로 고정한다
  const shown = useMemo(
    () => keysFor(option).map((k) => results[k]).filter((r): r is RouteResult => Boolean(r)),
    [results, option],
  );
  const origin = useMemo<LngLat | null>(() => (trip ? [trip.origin.lng, trip.origin.lat] : null), [trip]);
  const destination = useMemo<LngLat | null>(() => (trip ? [trip.destination.lng, trip.destination.lat] : null), [trip]);

  const link = useMemo<RouteLink | null>(() => {
    if (!trip) return null;
    const { origin: o, destination: d } = trip;
    return {
      // "현재 위치"는 앱이 직접 잡게 출발지를 비운다
      start: o.id === CURRENT_LOCATION_ID ? undefined : { name: o.name, lng: o.lng, lat: o.lat },
      destination: { name: d.name, lng: d.lng, lat: d.lat },
    };
  }, [trip]);

  const clearStations = useCallback(() => {
    stations.clear();
    setSelectedStation(null);
  }, [stations]);
  /** 출발·도착이 바뀌면 이전 검색에서 받은 주유소 결과도 버린다 */
  const forgetStations = useCallback(() => {
    stations.forget();
    setSelectedStation(null);
  }, [stations]);

  const loadStations = (f: FuelType) => {
    setSelectedStation(null);
    stations.load({ fuel: f, routes: shown.map((r) => ({ provider: r.provider, path: r.path, ...(r.highways ? { highways: r.highways } : {}) })) });
  };

  const data = stations.state.data;
  const items = useMemo(() => (data ? mergeStations(data.routes) : []), [data]);
  const cheapest = useMemo(() => (data ? cheapestIds(data.routes, data.fuel, 1) : {}), [data]);
  const topIds = useMemo(() => (data ? cheapestIds(data.routes, data.fuel, TOP_N) : {}), [data]);

  const result = origin && destination ? (
    <div className="flex flex-col gap-3">
      <CompareBar entries={entries} highlight={highlight} onHighlight={setHighlight} />
      {link && shown.length > 0 && <AppLinks providers={shown.map((r) => r.provider)} link={link} open={openApp} />}
      <div ref={mapBox} className="scroll-mt-2">
        {/* 지도 쪽 오류가 페이지 전체를 오류 화면으로 바꾸지 않게 */}
        <MapErrorBoundary className="h-[45vh] min-h-64 max-h-[640px] md:h-[55vh]" resetKey={`${origin}|${destination}`}>
          <MapView
            className="h-[45vh] min-h-64 max-h-[640px] md:h-[55vh]"
            routes={shown}
            highlight={highlight}
            origin={origin}
            destination={destination}
            createAdapter={createAdapter}
            onAdapter={setAdapter}
          />
        </MapErrorBoundary>
      </div>
      {avg && (
        <SectionBoundary>
          <NationalAvgBar avg={avg} fuel={fuel} />
        </SectionBoundary>
      )}
      {adapter && data && (
        <MapErrorBoundary resetKey={`${origin}|${destination}`}>
          <StationLayer
            adapter={adapter}
            items={items}
            fuel={data.fuel}
            fetchedAt={data.fetchedAt}
            cheapest={cheapest}
            mode={stationView}
            topIds={topIds}
            clusterRadiusM={clusterRadiusM(Math.max(0, ...shown.map((r) => r.distanceM)))}
            selectedId={selectedStation}
            onSelect={setSelectedStation}
            renderActions={(item) =>
              link && (
                <AppLinks
                  size="sm"
                  via
                  open={openApp}
                  providers={["naver", "tmap"]}
                  link={{ ...link, via: { name: item.station.name, lng: item.station.lng, lat: item.station.lat } }}
                />
              )
            }
          />
        </MapErrorBoundary>
      )}
      <OptionButtons
        selected={option}
        loading={(id) => keysFor(id).some((k) => state.pending[k])}
        onSelect={(id) => {
          if (id === option) return;
          setOption(id);
          setHighlight(null);
          clearStations();
          loadOption(id);
        }}
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-[#f3f4f6] pt-3">
        <FuelToggle
          value={fuel}
          onChange={(f) => {
            setFuel(f);
            // 보여 주는 중이거나 불러오는 중이면 새 유종으로 다시 (이전 요청은 취소)
            if (data || stations.state.loading) loadStations(f);
          }}
        />
        <button
          type="button"
          disabled={shown.length === 0 || stations.state.loading}
          onClick={() => (data ? clearStations() : loadStations(fuel))}
          className="ml-auto flex h-9 items-center gap-1.5 rounded-full bg-[#111827] px-4 text-sm font-semibold text-white disabled:bg-[#e5e7eb] disabled:text-[#9ca3af]"
        >
          {stations.state.loading && (
            <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          )}
          {stations.state.loading ? "주유소 찾는 중" : data ? "주유소 숨기기" : "주유소 보기"}
        </button>
      </div>
      {stations.state.error && (
        <p role="alert" className="px-1 text-sm text-red-600">
          {stations.state.error}
        </p>
      )}
      {data && (
        <SectionBoundary
          resetKey={data.fetchedAt}
          fallback={<p className="px-1 text-sm text-[#6b7280]">주유소 목록을 보여 주지 못했어요. 지도와 경로는 그대로 쓸 수 있어요.</p>}
        >
          {data.partial && <p className="px-1 text-xs text-[#92400e]">경로가 길어 일부 구간의 주유소만 보여드려요</p>}
          <StationViewToggle value={stationView} onChange={setStationView} />
          <StationSheet
            routes={data.routes}
            fuel={data.fuel}
            mode={stationView}
            cheapest={cheapest}
            topIds={topIds}
            selectedId={selectedStation}
            onSelect={(id) => {
              setSelectedStation(id);
              mapBox.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
            }}
          />
        </SectionBoundary>
      )}
      <p className="px-1 text-xs text-[#9ca3af]">API 기준 경로라 앱의 추천 경로와 다를 수 있어요. 유가는 오피넷 기준이에요.</p>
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
        forgetStations();
      }}
      onCompare={(origin, destination) => {
        setOption(DEFAULT_OPTION);
        setHighlight(null);
        forgetStations();
        compare({ origin, destination });
      }}
    />
  );
}
