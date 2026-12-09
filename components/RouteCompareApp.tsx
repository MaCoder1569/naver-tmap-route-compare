"use client";
/** 홈 화면: 장소 입력 → 경로 비교(카드 + 지도) → 옵션 전환 → 주유소. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AppLinks, { type OpenApp } from "@/components/route/AppLinks";
import CompareBar, { type CompareEntry } from "@/components/route/CompareBar";
import CctvLayer from "@/components/cctv/CctvLayer";
import CctvSheet from "@/components/cctv/CctvSheet";
import CctvToggle from "@/components/cctv/CctvToggle";
import TrafficToggle, { TrafficModeChip } from "@/components/map/TrafficToggle";
import FuelToggle from "@/components/station/FuelToggle";
import MapErrorBoundary from "@/components/map/MapErrorBoundary";
import MapView, { preloadDefaultMap, type CreateAdapter } from "@/components/map/MapView";
import NationalAvgBar from "@/components/price/NationalAvgBar";
import type { MapAdapter } from "@/components/map/MapAdapter";
import OptionButtons from "@/components/route/OptionButtons";
import SectionBoundary from "@/components/common/SectionBoundary";
import NearbyLayer from "@/components/station/NearbyLayer";
import NearbySheet, { type NearbySource } from "@/components/station/NearbySheet";
import RouteForm, { CURRENT_LOCATION_ID, browserLocate, type Locate } from "@/components/route/RouteForm";
import StationLayer from "@/components/station/StationLayer";
import StationSheet from "@/components/station/StationSheet";
import StationViewToggle from "@/components/station/StationViewToggle";
import type { RouteLink } from "@/lib/route/deeplink";
import { positionOnRoute, waypointAlongs } from "@/lib/shared/geo";
import { OPINET_DOWN_MESSAGE, ROUTE_LINE, TRAFFIC_LINE_MODES, type TrafficLineMode } from "@/lib/shared/config";
import { DEFAULT_SELECTION, effectiveOptions, getRouteOption, selectedPairs, showsOptionLabel, toggleOption, type RouteOptionId, type RouteSelection } from "@/lib/route/routeOptions";
import { DEFAULT_FUEL, TOP_N, cheapestIds, mergeStations, type StationItem, type StationViewMode } from "@/lib/station/stationView";
import type { FuelType, LngLat, Provider, RouteResult } from "@/lib/shared/types";
import type { PlaceFetcher } from "@/lib/place/usePlaceSearch";
import type { ReverseLookup } from "@/lib/place/reverseGeocodeClient";
import { keysFor, keysForSelection, useRouteCompare, type RoutesFetcher } from "@/lib/route/useRouteCompare";
import { useNationalAvg, type AvgPriceFetcher } from "@/lib/price/useNationalAvg";
import { useNearbyStations, type NearbyFetcher } from "@/lib/station/useNearbyStations";
import { useStations, type StationsFetcher } from "@/lib/station/useStations";
import { useCctvs, type CctvFetcher } from "@/lib/cctv/useCctvs";
import { useVisibleCctvs } from "@/lib/cctv/useVisibleCctvs";
import { shortStationName } from "@/lib/station/stationName";

export interface RouteCompareAppProps {
  placeFetcher?: PlaceFetcher;
  routesFetcher?: RoutesFetcher;
  stationsFetcher?: StationsFetcher;
  cctvFetcher?: CctvFetcher;
  nearbyFetcher?: NearbyFetcher;
  avgFetcher?: AvgPriceFetcher;
  locate?: Locate;
  reverse?: ReverseLookup;
  createAdapter?: CreateAdapter;
  openApp?: OpenApp;
}

export default function RouteCompareApp({ placeFetcher, routesFetcher, stationsFetcher, cctvFetcher, nearbyFetcher, avgFetcher, locate, reverse, createAdapter, openApp }: RouteCompareAppProps) {
  const { state, compare, loadOption } = useRouteCompare(routesFetcher);
  const stations = useStations(stationsFetcher);
  const nearby = useNearbyStations(nearbyFetcher);
  // 주변 보기 조회 지점: 현재 위치, 못 찾으면 출발지 (지금 검색 동안 한 번만 찾는다)
  const [nearbyAt, setNearbyAt] = useState<{ center: LngLat; source: NearbySource } | null>(null);
  const locateSeq = useRef(0);
  const { avg, failed: avgFailed } = useNationalAvg(avgFetcher);
  const [selection, setSelection] = useState<RouteSelection>(DEFAULT_SELECTION);
  const [highlight, setHighlight] = useState<Provider | null>(null);
  const [fuel, setFuel] = useState<FuelType>(DEFAULT_FUEL);
  const [stationView, setStationView] = useState<StationViewMode>("top");
  const [selectedStation, setSelectedStation] = useState<string | null>(null);
  const [adapter, setAdapter] = useState<MapAdapter | null>(null);
  const mapBox = useRef<HTMLDivElement>(null);

  // 검색하기 전에 지도 SDK 를 미리 받아 둔다 (테스트처럼 지도를 직접 주입하면 건너뜀)
  useEffect(() => {
    if (!createAdapter) preloadDefaultMap();
  }, [createAdapter]);

  // 두 회사 옵션이 다르면 카드에 옵션 이름도 (2026-11-27 사용자: "네이버  편한길", 같은 옵션이면 뺀다)
  const withOptionLabel = showsOptionLabel(selection);
  const entries: CompareEntry[] = keysForSelection(selection).map((key) => ({
    provider: key.split(":")[0] as Provider,
    ...(withOptionLabel ? { optionLabel: getRouteOption(key.split(":")[1] as RouteOptionId).label } : {}),
    result: state.results[key],
    error: state.errors[key],
    loading: Boolean(state.pending[key]),
  }));
  const { results, trip } = state;
  // 렌더마다 새 배열이 생기면 지도가 매번 다시 그려지므로 고정한다
  const shown = useMemo(
    () => keysForSelection(selection).map((k) => results[k]).filter((r): r is RouteResult => Boolean(r)),
    [results, selection],
  );
  const origin = useMemo<LngLat | null>(() => (trip ? [trip.origin.lng, trip.origin.lat] : null), [trip]);
  const destination = useMemo<LngLat | null>(() => (trip ? [trip.destination.lng, trip.destination.lat] : null), [trip]);
  const waypoints = useMemo<LngLat[]>(() => (trip?.waypoints ?? []).map((w) => [w.lng, w.lat]), [trip]);
  // 경로 CCTV: 지도 오른쪽 위 버튼으로 켜고 끈다. 켜 둔 채 옵션을 바꾸면 보이는 경로로 다시 부른다
  const [cctvOn, setCctvOn] = useState(false);
  const [selectedCctv, setSelectedCctv] = useState<string | null>(null);
  const cctv = useCctvs(shown, cctvOn, cctvFetcher);
  const cctvs = cctv.state.data?.cctvs;
  // 지도 아이콘과 시트의 이전·다음은 같은 목록 (줌에 따라 듬성듬성, 막히는 구간은 전부)
  const shownCctvs = useVisibleCctvs(adapter, cctvs, shown, selectedCctv);
  const selectCctv = useCallback(
    (id: string) => {
      setSelectedCctv(id);
      const c = cctvs?.find((x) => x.id === id);
      if (c) adapter?.panTo(c.position);
    },
    [adapter, cctvs],
  );
  const cctvSheetOpen = cctvOn && Boolean(selectedCctv);
  useEffect(() => {
    // 아래 시트에 지도가 가리지 않게 지도를 화면 위쪽으로 (시트 높이만큼 아래 여백이 생긴 뒤에)
    if (cctvSheetOpen) mapBox.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }, [cctvSheetOpen]);
  const closeCctv = useCallback(() => setSelectedCctv(null), []);
  // 네이버 실시간 교통(지도 전체): 오른쪽 위 버튼, 기본 꺼짐. 지원하는 지도(네이버)일 때만 버튼을 보인다.
  // 레이어가 실패하면 버튼만 다시 꺼지고 한 줄 안내, 지도·경로는 그대로 (장애 격리)
  const [trafficOn, setTrafficOn] = useState(false);
  const [trafficError, setTrafficError] = useState(false);
  // 켜 둔 동안 경로 선 방식(옆으로/반투명). 마지막 선택을 기억한다 (저장 실패해도 기본값으로 동작)
  const [trafficMode, setTrafficModeState] = useState<TrafficLineMode>(() => {
    try {
      const v = typeof window !== "undefined" ? window.localStorage.getItem(ROUTE_LINE.withTrafficLayer.storageKey) : null;
      return TRAFFIC_LINE_MODES.some((m) => m.mode === v) ? (v as TrafficLineMode) : ROUTE_LINE.withTrafficLayer.mode;
    } catch {
      return ROUTE_LINE.withTrafficLayer.mode;
    }
  });
  const setTrafficMode = (m: TrafficLineMode) => {
    setTrafficModeState(m);
    try {
      window.localStorage.setItem(ROUTE_LINE.withTrafficLayer.storageKey, m);
    } catch {
      // 저장 못 해도 이번에는 그대로 쓴다
    }
  };
  const trafficSupported = Boolean(adapter?.setTrafficLayer);
  const toggleTraffic = () => {
    const next = !trafficOn;
    const ok = adapter?.setTrafficLayer?.(next) ?? false;
    setTrafficError(!ok);
    setTrafficOn(ok ? next : false);
  };
  // 지도가 새로 만들어지면(새 검색 등) 켜 둔 상태를 새 지도에도 적용한다
  const trafficOnRef = useRef(trafficOn);
  useEffect(() => {
    trafficOnRef.current = trafficOn;
  }, [trafficOn]);
  useEffect(() => {
    if (trafficOnRef.current) adapter?.setTrafficLayer?.(true);
  }, [adapter]);
  useEffect(() => {
    if (!trafficError) return;
    const t = setTimeout(() => setTrafficError(false), 4000);
    return () => clearTimeout(t);
  }, [trafficError]);
  // CCTV 안내는 교통 보기 선택 칸이 떠 있으면 그 아래로
  const cctvMsgTop = trafficOn ? "top-[5.5rem]" : "top-12";
  // 지도·주유소 레이어를 다시 그릴 기준 (경유지가 바뀌어도 새로)
  const tripKey = `${origin}|${waypoints.join(";")}|${destination}`;

  const link = useMemo<RouteLink | null>(() => {
    if (!trip) return null;
    const { origin: o, destination: d } = trip;
    return {
      // "현재 위치"는 앱이 직접 잡게 출발지를 비운다
      start: o.id === CURRENT_LOCATION_ID ? undefined : { name: o.name, lng: o.lng, lat: o.lat },
      destination: { name: d.name, lng: d.lng, lat: d.lat },
      ...(trip.waypoints?.length ? { vias: trip.waypoints.map((w) => ({ name: w.name, lng: w.lng, lat: w.lat })) } : {}),
    };
  }, [trip]);

  /** 주유소를 들를 때 몇 번째 경유지 뒤에 넣을지: 그 주유소가 있는 경로에서 경유지들의 위치(요청 순서대로 찾음)와 비교 */
  const viaIndexOf = (item: StationItem): number => {
    if (waypoints.length === 0) return 0;
    try {
      const route = shown.find((r) => item.along[r.provider] !== undefined && r.path.length >= 2);
      // 주변 주유소는 경로 위치가 없으니 보이는 첫 경로에서 가장 가까운 지점으로 잰다
      const fallback = route ? undefined : shown.find((r) => r.path.length >= 2);
      if (!route && !fallback) return waypoints.length;
      const r = (route ?? fallback)!;
      const at = route ? item.along[route.provider]! : positionOnRoute([item.station.lng, item.station.lat], r.path).distAlongRouteM;
      return waypointAlongs(waypoints, r.path).filter((along) => along < at).length;
    } catch {
      return waypoints.length;
    }
  };

  const clearStations = useCallback(() => {
    stations.clear();
    nearby.clear();
    locateSeq.current++;
    setStationView((v) => (v === "nearby" ? "top" : v));
    setSelectedStation(null);
  }, [stations, nearby]);
  /** 출발·도착이 바뀌면 이전 검색에서 받은 주유소 결과도 버린다 */
  const forgetStations = useCallback(() => {
    stations.forget();
    nearby.forget();
    locateSeq.current++;
    setNearbyAt(null);
    setStationView((v) => (v === "nearby" ? "top" : v));
    setSelectedStation(null);
  }, [stations, nearby]);

  /** 주변 보기: 위치를 (처음이면) 찾고 그 주변 최저가를 부른다. 위치를 못 찾으면 출발지로 */
  const loadNearby = async (f: FuelType) => {
    setSelectedStation(null);
    if (nearbyAt) return nearby.load({ center: nearbyAt.center, fuel: f });
    if (!origin) return;
    const seq = ++locateSeq.current;
    nearby.start();
    let at: { center: LngLat; source: NearbySource };
    try {
      const { lng, lat } = await (locate ?? browserLocate)();
      if (!Number.isFinite(lng) || !Number.isFinite(lat)) throw new Error("위치 없음");
      at = { center: [lng, lat], source: "here" };
    } catch {
      at = { center: origin, source: "origin" };
    }
    if (seq !== locateSeq.current) return;
    setNearbyAt(at);
    nearby.load({ center: at.center, fuel: f });
  };

  const loadStations = (f: FuelType) => {
    setSelectedStation(null);
    stations.load({ fuel: f, routes: shown.map((r) => ({ provider: r.provider, path: r.path, ...(r.highways ? { highways: r.highways } : {}) })) });
  };

  const data = stations.state.data;
  // 주변 보기를 떠나면 지도를 다시 경로에 맞춘다
  const restorePoints = useMemo<LngLat[]>(
    () => [...(origin ? [origin] : []), ...(destination ? [destination] : []), ...waypoints, ...shown.flatMap((r) => r.path)],
    [origin, destination, waypoints, shown],
  );
  const items = useMemo(() => (data ? mergeStations(data.routes) : []), [data]);
  const cheapest = useMemo(() => (data ? cheapestIds(data.routes, data.fuel, 1) : {}), [data]);
  const topIds = useMemo(() => (data ? cheapestIds(data.routes, data.fuel, TOP_N) : {}), [data]);

  // 오피넷이 안 되면 가격 자리에 문구만 두고 주유소 보기는 숨긴다 (2026-11-26 사용자)
  const opinetDown = avgFailed || Boolean(stations.state.error?.startsWith(OPINET_DOWN_MESSAGE));

  const result = origin && destination ? (
    <div className="flex flex-col gap-3">
      <CompareBar entries={entries} highlight={highlight} onHighlight={setHighlight} />
      {link && shown.length > 0 && <AppLinks providers={shown.map((r) => r.provider)} link={link} open={openApp} />}
      <OptionButtons
        selection={selection}
        loading={(id) => keysFor(id).some((k) => state.pending[k])}
        onSelect={(id) => {
          // 같이 비교 중인 공통 옵션을 다시 누르면 그대로. 한쪽 옵션이 켜져 있으면 그것들만 끈다 (2026-11-27 사용자)
          const next = toggleOption(selection, id);
          if (JSON.stringify(next) === JSON.stringify(selection)) return;
          setSelection(next);
          setHighlight(null);
          clearStations();
          // 새로 켠 옵션만 (없는 결과면) 부른다. 끄기만 했으면 호출 없음 (남은 쪽이 실패했어도 다시 부르지 않는다)
          const before = effectiveOptions(selection);
          const added = selectedPairs(next).filter(({ provider, option }) => before[provider] !== option);
          for (const o of new Set(added.map((x) => x.option))) loadOption(o);
        }}
      />
      {/* 전국 평균가(경유·휘발유 두 줄) 옆에 주유소 보기. 누르면 유종(기본 경유)·목록이 나온다 (2026-11-27 사용자, B안) */}
      <div className="flex items-center gap-2 border-t border-[#f3f4f6] pt-3">
        <div className="min-w-0 flex-1">
          {opinetDown ? (
            <p className="px-1 text-xs text-[#6b7280]">오늘 가격: {OPINET_DOWN_MESSAGE}로 가격을 불러오지 못했어요</p>
          ) : (
            avg && (
              <SectionBoundary>
                <NationalAvgBar avg={avg} fuel={fuel} />
              </SectionBoundary>
            )
          )}
        </div>
        {(!opinetDown || data) && (
          <button
            type="button"
            disabled={shown.length === 0 || stations.state.loading}
            onClick={() => {
              if (data) return clearStations();
              setFuel(DEFAULT_FUEL);
              loadStations(DEFAULT_FUEL);
            }}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#111827] px-4 text-sm font-semibold text-white disabled:bg-[#e5e7eb] disabled:text-[#9ca3af]"
          >
            {stations.state.loading && (
              <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
            )}
            {stations.state.loading ? "주유소 찾는 중" : data ? "주유소 숨기기" : "주유소 보기"}
          </button>
        )}
      </div>
      {(data || stations.state.loading) && (
        <FuelToggle
          value={fuel}
          onChange={(f) => {
            setFuel(f);
            // 보여 주는 중이거나 불러오는 중이면 새 유종으로 다시 (이전 요청은 취소, 받아 둔 유종은 재호출 없음).
            // 주변 보기에서는 주변만 부르고, 경로 주유소는 최저가·전체로 돌아갈 때 부른다 (오피넷 아끼기, 실패가 번지지 않게)
            if (stationView === "nearby") void loadNearby(f);
            else loadStations(f);
          }}
        />
      )}
      {stations.state.error && !opinetDown && (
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
          <StationViewToggle
            value={stationView}
            onChange={(m) => {
              setStationView(m);
              setSelectedStation(null);
              if (m === "nearby") void loadNearby(fuel);
              else if (data.fuel !== fuel) loadStations(fuel);
            }}
          />
          {stationView === "nearby" ? (
            <SectionBoundary fallback={<p className="px-1 text-sm text-[#6b7280]">주변 주유소를 보여 주지 못했어요.</p>}>
              {nearbyAt?.source === "origin" && (
                <p className="px-1 text-xs text-[#92400e]">현재 위치를 알 수 없어 출발지({trip?.origin.name}) 주변으로 보여드려요</p>
              )}
              {nearby.state.error ? (
                <p role="alert" className="px-1 text-sm text-red-600">
                  {nearby.state.error}
                </p>
              ) : nearby.state.data && nearbyAt && !nearby.state.loading ? (
                <NearbySheet
                  key={nearby.state.data.fetchedAt}
                  data={nearby.state.data}
                  source={nearbyAt.source}
                  selectedId={selectedStation}
                  onSelect={(id) => {
                    setSelectedStation(id);
                    mapBox.current?.scrollIntoView?.({ behavior: "smooth", block: "start" });
                  }}
                />
              ) : (
                <p className="flex items-center justify-center gap-2 p-4 text-sm text-[#4b5563]">
                  <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                  주변 주유소 찾는 중
                </p>
              )}
            </SectionBoundary>
          ) : (
            <StationSheet
              key={`${data.fetchedAt}-${stationView}`}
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
          )}
        </SectionBoundary>
      )}
      {/* 지도는 맨 아래: 스크롤하다 지도에 걸려 아래로 못 내려가는 일을 막는다 (2026-11-26 사용자) */}
      <div ref={mapBox} className="scroll-mt-2">
        {/* 지도 쪽 오류가 페이지 전체를 오류 화면으로 바꾸지 않게 */}
        <MapErrorBoundary className="h-[45vh] min-h-64 max-h-[640px] md:h-[55vh]" resetKey={tripKey}>
          <MapView
            className="h-[45vh] min-h-64 max-h-[640px] md:h-[55vh]"
            routes={shown}
            highlight={highlight}
            origin={origin}
            destination={destination}
            waypoints={waypoints}
            createAdapter={createAdapter}
            onAdapter={setAdapter}
            trafficLayerOn={trafficOn}
            trafficMode={trafficMode}
            overlay={
              <>
                {trafficSupported && (
                  <TrafficToggle
                    on={trafficOn}
                    onToggle={toggleTraffic}
                  />
                )}
                {trafficOn && <TrafficModeChip mode={trafficMode} onChange={setTrafficMode} />}
                {trafficError && (
                  <p role="alert" className="pointer-events-none absolute top-12 right-2 z-10 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] text-red-600 shadow-sm">
                    실시간 교통을 표시하지 못했어요
                  </p>
                )}
                <CctvToggle
                  on={cctvOn}
                  loading={cctv.state.loading}
                  onToggle={() => {
                    setCctvOn((v) => !v);
                    setSelectedCctv(null);
                  }}
                />
                {cctvOn && cctv.state.error && (
                  <div role="alert" className={`absolute ${cctvMsgTop} right-2 z-10 flex max-w-[70%] items-center gap-2 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] text-red-600 shadow-sm`}>
                    <span>{cctv.state.error}</span>
                    <button type="button" onClick={cctv.retry} className="shrink-0 font-bold text-[#111827] underline">
                      다시
                    </button>
                  </div>
                )}
                {cctvOn && cctv.state.data?.partial && (
                  <div role="status" className={`absolute ${cctvMsgTop} right-2 z-10 flex max-w-[70%] items-center gap-2 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] text-[#4b5563] shadow-sm`}>
                    <span>일부 구간은 CCTV 를 확인하지 못했어요</span>
                    <button type="button" onClick={cctv.retry} className="shrink-0 font-bold text-[#111827] underline">
                      다시
                    </button>
                  </div>
                )}
                {cctvOn && cctvs?.length === 0 && !cctv.state.data?.partial && (
                  <p className={`pointer-events-none absolute ${cctvMsgTop} right-2 z-10 rounded-lg bg-white/95 px-2.5 py-1.5 text-[11px] text-[#4b5563] shadow-sm`}>
                    가는 길에 CCTV 가 없어요 (고속도로·국도만)
                  </p>
                )}
              </>
            }
          />
        </MapErrorBoundary>
      </div>
      {adapter && data && stationView !== "nearby" && (
        <MapErrorBoundary resetKey={tripKey}>
          <StationLayer
            adapter={adapter}
            items={items}
            fuel={data.fuel}
            cheapest={cheapest}
            mode={stationView}
            topIds={topIds}
            selectedId={selectedStation}
            onSelect={setSelectedStation}
            renderActions={(item) =>
              link && (
                <AppLinks
                  size="sm"
                  open={openApp}
                  providers={["naver", "tmap"]}
                  link={{
                    ...link,
                    via: { name: shortStationName(item.station.name, item.station.brand), lng: item.station.lng, lat: item.station.lat },
                    viaIndex: viaIndexOf(item),
                  }}
                />
              )
            }
          />
        </MapErrorBoundary>
      )}
      {adapter && cctvOn && cctvs && (
        <MapErrorBoundary resetKey={tripKey}>
          <CctvLayer adapter={adapter} cctvs={shownCctvs ?? cctvs} selectedId={selectedCctv} onSelect={selectCctv} />
        </MapErrorBoundary>
      )}
      {cctvOn && cctvs && selectedCctv && (
        <>
          {/* 시트 높이만큼 아래 여백: 지도를 시트 위로 올릴 수 있게 */}
          <div aria-hidden className="h-[min(70vh,26rem)]" />
          <CctvSheet cctvs={shownCctvs ?? cctvs} selectedId={selectedCctv} onSelect={selectCctv} onClose={closeCctv} />
        </>
      )}
      {adapter && data && stationView === "nearby" && nearby.state.data && nearbyAt && (
        <MapErrorBoundary resetKey={tripKey}>
          <NearbyLayer
            adapter={adapter}
            restorePoints={restorePoints}
            data={nearby.state.data}
            source={nearbyAt.source}
            selectedId={selectedStation}
            onSelect={setSelectedStation}
            renderActions={(item) =>
              link && (
                <AppLinks
                  size="sm"
                  open={openApp}
                  providers={["naver", "tmap"]}
                  link={{
                    ...link,
                    via: { name: shortStationName(item.station.name, item.station.brand), lng: item.station.lng, lat: item.station.lat },
                    viaIndex: viaIndexOf(item),
                  }}
                />
              )
            }
          />
        </MapErrorBoundary>
      )}
    </div>
  ) : undefined;

  return (
    <RouteForm
      fetcher={placeFetcher}
      locate={locate}
      reverse={reverse}
      result={result}
      onCompare={(origin, destination, waypoints) => {
        setSelection(DEFAULT_SELECTION);
        setHighlight(null);
        forgetStations();
        setSelectedCctv(null);
        compare({ origin, destination, waypoints });
      }}
    />
  );
}
