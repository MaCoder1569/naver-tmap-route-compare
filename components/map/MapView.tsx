"use client";
/**
 * 두 경로를 한 지도에 겹쳐 그린다 (DESIGN F4). 지도 SDK 는 MapAdapter 로만 다룬다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { MapAdapter, RouteStyle } from "@/components/map/MapAdapter";
import { PROVIDER_COLORS, ROUTE_LINE, TRAFFIC, type TrafficLineMode } from "@/lib/shared/config";
import type { LngLat, Provider, RouteResult } from "@/lib/shared/types";
import { endpointPinHtml, myLocationHtml, waypointPinHtml } from "./pins";
import MyLocationButton from "./MyLocationButton";
import { useMyLocation } from "@/lib/place/useMyLocation";

export interface AdapterResult {
  adapter: MapAdapter;
  /** 간이 지도로 대신할 때 안내 문구 */
  notice?: string;
  /**
   * 지도를 만든 뒤에 못 쓰게 되면(예: 네이버 인증 실패는 SDK 로딩 뒤에 온다) 안내 문구와 함께 알린다.
   * 구독 해제 함수를 돌려준다.
   */
  onFail?: (cb: (notice: string) => void) => () => void;
}
export type CreateAdapter = (el: HTMLElement) => Promise<AdapterResult>;

/** 네이버 지도를 쓰고, 못 쓰면 간이 지도로 대신한다 (SDK 는 필요할 때만 불러온다) */
export const createDefaultAdapter: CreateAdapter = async (el) => {
  const { SvgMapAdapter } = await import("@/components/map/SvgMapAdapter");
  const clientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;
  if (!clientId) return { adapter: new SvgMapAdapter(el), notice: "지도 키가 없어 간이 지도로 보여드려요." };
  try {
    const { NaverMapAdapter, loadNaverMaps, onNaverAuthFailure } = await import(
      "@/components/map/NaverMapAdapter"
    );
    return {
      adapter: new NaverMapAdapter(await loadNaverMaps(clientId), el),
      onFail: (cb) => onNaverAuthFailure((reason) => cb(`${reason} 간이 지도로 보여드려요.`)),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { adapter: new SvgMapAdapter(el), notice: `${msg} 간이 지도로 보여드려요.` };
  }
};

/**
 * 첫 화면을 여는 동안 네이버 지도 SDK 를 미리 받아 둔다. 예전엔 검색 결과가 나온 뒤에야 받기 시작해
 * 첫 검색 때 지도가 늦게 떴다 (2026-11-26 사용자 "처음 로딩이 느리다"). 실패는 여기서 무시하고,
 * 지도를 그릴 때 기존 처리(간이 지도로 대체)가 그대로 맡는다.
 */
export function preloadDefaultMap(): void {
  const clientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;
  if (!clientId || typeof window === "undefined") return;
  import("@/components/map/NaverMapAdapter")
    .then(({ loadNaverMaps }) => loadNaverMaps(clientId))
    .catch(() => {});
}

/** side = 두 경로를 함께 보여서 나란히 놓으려고 옆으로 옮기는지 */
/** trafficLayer: 실시간 교통을 켰을 때 경로 선 방식 (끄면 false) */
export function routeStyle(
  provider: Provider,
  highlight: Provider | null,
  side = false,
  trafficLayer: TrafficLineMode | false = false,
): RouteStyle {
  const base = ROUTE_LINE[provider];
  const on = highlight === provider;
  const off = highlight !== null && !on;
  const style: RouteStyle = {
    color: PROVIDER_COLORS[provider],
    width: base.width + (on ? ROUTE_LINE.highlightExtraWidth : 0),
    opacity: off ? ROUTE_LINE.dimOpacity : ROUTE_LINE.opacity,
    // 강조한 경로는 맨 위로
    zIndex: on ? 50 : base.zIndex,
    ...(side ? { offsetPx: base.offsetPx } : {}),
  };
  if (!trafficLayer) return style;
  // 실시간 교통을 켜면 밑의 도로 교통 색이 보이게 (사용자가 고른 방식)
  const t = ROUTE_LINE.withTrafficLayer;
  if (trafficLayer === "translucent") {
    return { ...style, opacity: off ? t.translucent.dimOpacity : t.translucent.opacity };
  }
  return {
    ...style,
    width: t.beside.width + (on ? ROUTE_LINE.highlightExtraWidth : 0),
    offsetPx: t.beside.offsetPx[provider],
  };
}

/** 혼잡도는 처음부터 모든 경로에 덧칠하고, 카드로 강조하면 그 경로에만 남긴다 (흐려진 경로는 원래 색만) */
export function showsTraffic(r: RouteResult, highlight: Provider | null): boolean {
  if (!TRAFFIC.display[r.provider] || !r.traffic?.length) return false;
  return highlight === null || highlight === r.provider;
}

/** 서행·정체 구간만 경로 선 안쪽에 덧칠한다 (원활·정보 없음은 경로 원래 색) */
export function trafficStyles(r: RouteResult, base: RouteStyle): { path: LngLat[]; style: RouteStyle }[] {
  const out: { path: LngLat[]; style: RouteStyle }[] = [];
  for (const span of r.traffic ?? []) {
    if (span.level === "smooth") continue;
    out.push({
      path: r.path.slice(span.from, span.to + 1),
      style: {
        color: TRAFFIC.colors[span.level],
        width: Math.max(TRAFFIC.minWidth, base.width - TRAFFIC.insetPx),
        opacity: 1,
        zIndex: base.zIndex + 1,
        ...(base.offsetPx ? { offsetPx: base.offsetPx } : {}),
      },
    });
  }
  return out;
}

const NO_WAYPOINTS: LngLat[] = [];

export interface MapViewProps {
  routes: RouteResult[];
  highlight: Provider | null;
  origin: LngLat;
  destination: LngLat;
  /** 경유지 (번호 핀) */
  waypoints?: LngLat[];
  createAdapter?: CreateAdapter;
  /** 지도가 준비되면 (주유소 마커 등 다른 레이어용) */
  onAdapter?: (adapter: MapAdapter | null) => void;
  className?: string;
  /** 지도 위에 얹을 버튼 등 (예: 오른쪽 위 CCTV 켜기) */
  overlay?: ReactNode;
  /** 지도 전체 실시간 교통을 켰을 때: 경로 선을 가늘게, 경로 혼잡도 덧칠·안내는 뺀다 */
  trafficLayerOn?: boolean;
  /** 실시간 교통을 켰을 때 경로 선 방식 */
  trafficMode?: TrafficLineMode;
}

export default function MapView({
  routes,
  highlight,
  origin,
  destination,
  waypoints = NO_WAYPOINTS,
  createAdapter = createDefaultAdapter,
  onAdapter,
  className = "",
  overlay,
  trafficLayerOn = false,
  trafficMode = ROUTE_LINE.withTrafficLayer.mode,
}: MapViewProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [adapter, setAdapter] = useState<MapAdapter | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const drawn = useRef(new Set<string>());

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    // 효과가 다시 돌 때(다시 마운트 등) 이전 지도와 새 지도가 같은 요소를 나눠 쓰지 않게,
    // 매번 새 칸을 만들어 넘긴다. 이전 지도를 치울 때 새 지도의 DOM 까지 지우는 일을 막는다.
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;inset:0";
    root.appendChild(el);
    let alive = true;
    let created: MapAdapter | null = null;
    let unsubscribe: (() => void) | undefined;
    createAdapter(el).then(({ adapter: a, notice: n, onFail }) => {
      if (!alive) {
        a.destroy();
        el.remove();
        return;
      }
      created = a;
      setAdapter(a);
      setNotice(n ?? null);
      unsubscribe = onFail?.(async (failNotice) => {
        if (!alive || created !== a) return;
        try {
          a.destroy();
        } catch {
          // 망가진 지도는 정리 중 오류가 날 수 있다
        }
        el.replaceChildren();
        const { SvgMapAdapter } = await import("@/components/map/SvgMapAdapter");
        if (!alive) return;
        const fallback = new SvgMapAdapter(el);
        created = fallback;
        drawn.current.clear();
        setAdapter(fallback);
        setNotice(failNotice);
      });
    });
    return () => {
      alive = false;
      unsubscribe?.();
      created?.destroy();
      if (created) el.remove();
      drawn.current.clear();
    };
  }, [createAdapter]);

  useEffect(() => {
    onAdapter?.(adapter);
  }, [adapter, onAdapter]);

  // 경로·출발/도착 마커
  useEffect(() => {
    if (!adapter) return;
    const next = new Set<string>();
    routes.forEach((r) => {
      const id = `route:${r.provider}`;
      const style = routeStyle(r.provider, highlight, routes.length === 2, trafficLayerOn && trafficMode);
      adapter.drawRoute(id, r.path, style);
      next.add(id);
      if (!trafficLayerOn && showsTraffic(r, highlight)) {
        trafficStyles(r, style).forEach((t, k) => {
          const tid = `traffic:${r.provider}:${k}`;
          adapter.drawRoute(tid, t.path, t.style);
          next.add(tid);
        });
      }
      // 경로 위 "네이버 58분" 같은 시간 말풍선은 뺐다 (2026-11-26 사용자: 지도에는 길만)
    });
    adapter.addMarker("pin:origin", origin, { html: endpointPinHtml("origin"), anchor: [0, 0], zIndex: 400, title: "출발" });
    adapter.addMarker("pin:destination", destination, { html: endpointPinHtml("destination"), anchor: [0, 0], zIndex: 400, title: "도착" });
    next.add("pin:origin");
    next.add("pin:destination");
    waypoints.forEach((w, i) => {
      const id = `pin:waypoint:${i}`;
      adapter.addMarker(id, w, { html: waypointPinHtml(i + 1), anchor: [0, 0], zIndex: 400, title: `경유지 ${i + 1}` });
      next.add(id);
    });
    for (const id of drawn.current) {
      if (next.has(id)) continue;
      if (id.startsWith("route:") || id.startsWith("traffic:")) adapter.removeRoute(id);
      else adapter.removeMarker(id);
    }
    drawn.current = next;
  }, [adapter, routes, highlight, origin, destination, waypoints, trafficLayerOn, trafficMode]);

  // 경로가 바뀔 때만 화면 맞춤 (강조만 바뀔 때는 그대로)
  const fitKey = useMemo(
    () => routes.map((r) => `${r.provider}:${r.option}:${r.path.length}`).join("|") + `|${origin}|${waypoints.join(";")}|${destination}`,
    [routes, origin, destination, waypoints],
  );
  const fitPoints = useRef<LngLat[]>([]);
  useEffect(() => {
    fitPoints.current = [origin, destination, ...waypoints, ...routes.flatMap((r) => r.path)];
  }, [routes, origin, destination, waypoints]);
  useEffect(() => {
    adapter?.fitBounds(fitPoints.current, 48);
  }, [adapter, fitKey]);

  // 내 위치 파란 점 (권한을 이미 허용했거나 버튼을 눌렀을 때만). 실패해도 점만 빠진다
  const panToMe = useCallback((p: LngLat) => adapter?.panTo(p), [adapter]);
  const { me, message: meMessage, locating, locate } = useMyLocation(panToMe);
  useEffect(() => {
    if (!adapter) return;
    try {
      if (me) adapter.addMarker("me:location", me.position, { html: myLocationHtml(me.heading), anchor: [0, 0], zIndex: 350, title: "내 위치" });
      else adapter.removeMarker("me:location");
    } catch {
      // 내 위치 점은 못 그려도 지도는 그대로
    }
  }, [adapter, me]);

  const trafficNote = trafficLayerOn ? undefined : routes.map((r) => TRAFFIC.note[r.provider]).find(Boolean);

  return (
    // isolate: 마커 z-index 가 지도 밖(아래 시트 등)으로 새지 않게. 지도 칸도 따로 묶어 위 버튼이 마커에 가리지 않게
    <div className={`relative isolate overflow-hidden rounded-2xl bg-[#eef2f5] ${className}`}>
      <div ref={ref} className="absolute inset-0 isolate" data-testid="map" />
      {trafficNote && (
        <p
          className="pointer-events-none absolute top-2 left-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] text-black shadow-sm"
          data-testid="traffic-note"
        >
          {trafficNote}
        </p>
      )}
      {overlay}
      <MyLocationButton on={Boolean(me)} locating={locating} onClick={locate} />
      {notice && (
        <p className="pointer-events-none absolute right-12 bottom-2 left-2 rounded-lg bg-white/85 px-2 py-1 text-[11px] text-[#4b5563]">{notice}</p>
      )}
      {meMessage && (
        <p role="status" className="pointer-events-none absolute right-12 bottom-2 left-2 rounded-lg bg-[#111827]/85 px-2 py-1.5 text-xs text-white">
          {meMessage}
        </p>
      )}
    </div>
  );
}
