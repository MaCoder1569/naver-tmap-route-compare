"use client";
/**
 * 두 경로를 한 지도에 겹쳐 그린다 (DESIGN F4). 지도 SDK 는 MapAdapter 로만 다룬다.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { MapAdapter, RouteStyle } from "@/components/map/MapAdapter";
import { PROVIDER_COLORS, ROUTE_LINE, TRAFFIC } from "@/lib/config";
import { pointAtFraction } from "@/lib/pathPoint";
import { PROVIDER_LABEL, formatDuration } from "@/lib/routeFormat";
import type { LngLat, Provider, RouteResult } from "@/lib/types";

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

export function routeStyle(provider: Provider, highlight: Provider | null): RouteStyle {
  const base = ROUTE_LINE[provider];
  const on = highlight === provider;
  const off = highlight !== null && !on;
  return {
    color: PROVIDER_COLORS[provider],
    width: base.width + (on ? ROUTE_LINE.highlightExtraWidth : 0),
    opacity: off ? ROUTE_LINE.dimOpacity : ROUTE_LINE.opacity,
    // 강조한 경로는 맨 위로
    zIndex: on ? 50 : base.zIndex,
  };
}

/** 혼잡도는 강조한 경로(또는 하나만 보일 때 그 경로)에만 덧칠한다. 두 선이 겹쳐도 어느 경로 얘기인지 헷갈리지 않게 */
export function showsTraffic(r: RouteResult, routes: RouteResult[], highlight: Provider | null): boolean {
  if (!r.traffic?.length) return false;
  return highlight === r.provider || (highlight === null && routes.length === 1);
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
      },
    });
  }
  return out;
}

const labelHtml = (provider: Provider, text: string, dim: boolean) =>
  `<div style="transform:translate(-50%,-100%);margin-top:-6px;white-space:nowrap;padding:3px 8px;border-radius:999px;` +
  `background:${PROVIDER_COLORS[provider]};color:#fff;font:600 12px/1.4 system-ui,sans-serif;` +
  `box-shadow:0 1px 3px rgba(0,0,0,.25);opacity:${dim ? 0.5 : 1}">${text}</div>`;

const pinHtml = (kind: "origin" | "destination") =>
  `<div style="transform:translate(-50%,-50%);width:16px;height:16px;border-radius:50%;box-sizing:border-box;` +
  `border:3px solid #111827;background:${kind === "origin" ? "#fff" : "#111827"};box-shadow:0 0 0 2px #fff"></div>`;

export interface MapViewProps {
  routes: RouteResult[];
  highlight: Provider | null;
  origin: LngLat;
  destination: LngLat;
  createAdapter?: CreateAdapter;
  /** 지도가 준비되면 (주유소 마커 등 다른 레이어용) */
  onAdapter?: (adapter: MapAdapter | null) => void;
  className?: string;
}

export default function MapView({
  routes,
  highlight,
  origin,
  destination,
  createAdapter = createDefaultAdapter,
  onAdapter,
  className = "",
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

  // 경로·말풍선·출발/도착 마커
  useEffect(() => {
    if (!adapter) return;
    const next = new Set<string>();
    routes.forEach((r, i) => {
      const id = `route:${r.provider}`;
      const style = routeStyle(r.provider, highlight);
      adapter.drawRoute(id, r.path, style);
      next.add(id);
      if (showsTraffic(r, routes, highlight)) {
        trafficStyles(r, style).forEach((t, k) => {
          const tid = `traffic:${r.provider}:${k}`;
          adapter.drawRoute(tid, t.path, t.style);
          next.add(tid);
        });
      }
      // 두 말풍선이 겹치지 않게 조금 어긋난 지점에 둔다
      const at = routes.length === 2 ? (i === 0 ? 0.4 : 0.6) : 0.5;
      const labelId = `label:${r.provider}`;
      const dim = highlight !== null && highlight !== r.provider;
      adapter.addMarker(labelId, pointAtFraction(r.path, at), {
        html: labelHtml(r.provider, `${PROVIDER_LABEL[r.provider]} ${formatDuration(r.durationSec)}`, dim),
        anchor: [0, 0],
        zIndex: highlight === r.provider ? 300 : 200,
      });
      next.add(labelId);
    });
    adapter.addMarker("pin:origin", origin, { html: pinHtml("origin"), anchor: [0, 0], zIndex: 400, title: "출발" });
    adapter.addMarker("pin:destination", destination, { html: pinHtml("destination"), anchor: [0, 0], zIndex: 400, title: "도착" });
    for (const id of drawn.current) {
      if (next.has(id)) continue;
      if (id.startsWith("route:") || id.startsWith("traffic:")) adapter.removeRoute(id);
      else adapter.removeMarker(id);
    }
    drawn.current = next;
  }, [adapter, routes, highlight, origin, destination]);

  // 경로가 바뀔 때만 화면 맞춤 (강조만 바뀔 때는 그대로)
  const fitKey = useMemo(
    () => routes.map((r) => `${r.provider}:${r.option}:${r.path.length}`).join("|") + `|${origin}|${destination}`,
    [routes, origin, destination],
  );
  const fitPoints = useRef<LngLat[]>([]);
  useEffect(() => {
    fitPoints.current = [origin, destination, ...routes.flatMap((r) => r.path)];
  }, [routes, origin, destination]);
  useEffect(() => {
    adapter?.fitBounds(fitPoints.current, 48);
  }, [adapter, fitKey]);

  const trafficShown = routes.some((r) => showsTraffic(r, routes, highlight));
  const trafficHint = !trafficShown && highlight === null && routes.some((r) => r.traffic?.length);

  return (
    <div className={`relative overflow-hidden rounded-2xl bg-[#eef2f5] ${className}`}>
      <div ref={ref} className="absolute inset-0" data-testid="map" />
      {(trafficShown || trafficHint) && (
        <div
          className="pointer-events-none absolute top-2 left-2 flex items-center gap-2 rounded-full bg-white/90 px-2.5 py-1 text-[11px] text-[#374151] shadow-sm"
          data-testid="traffic-legend"
        >
          {trafficShown ? (
            <>
              <span className="flex items-center gap-1">
                <i className="inline-block h-1.5 w-3 rounded-full" style={{ background: TRAFFIC.colors.slow }} />
                서행
              </span>
              <span className="flex items-center gap-1">
                <i className="inline-block h-1.5 w-3 rounded-full" style={{ background: TRAFFIC.colors.jam }} />
                정체
              </span>
            </>
          ) : (
            <span>카드를 누르면 막히는 구간이 보여요</span>
          )}
        </div>
      )}
      {notice && (
        <p className="pointer-events-none absolute right-2 bottom-2 left-2 rounded-lg bg-white/85 px-2 py-1 text-[11px] text-[#4b5563]">{notice}</p>
      )}
    </div>
  );
}
