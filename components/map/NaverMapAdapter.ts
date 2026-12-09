/**
 * 네이버 Dynamic Map(Web) JS SDK 구현. SDK를 직접 부르는 곳은 이 파일뿐이다.
 * 필요한 SDK 기능만 최소 타입으로 선언한다.
 */
import { NAVER_MAP_SDK, NAVER_TRAFFIC_LAYER } from "@/lib/shared/config";
import type { LngLat } from "@/lib/shared/types";
import { boundsOf, offsetLngLatPath, type MapAdapter, type MarkerOptions, type RouteStyle } from "./MapAdapter";

/* eslint-disable @typescript-eslint/no-explicit-any */
type NaverMaps = any;
declare global {
  interface Window {
    naver?: { maps: NaverMaps };
    navermap_authFailure?: () => void;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */

let loading: Promise<NaverMaps> | null = null;

export const NAVER_AUTH_FAILED_MESSAGE = "네이버 지도 인증에 실패했어요. (NCP 콘솔 Web 서비스 URL에 이 주소가 등록됐는지 확인)";

/**
 * 인증 실패는 스크립트 onload 가 끝난 뒤(지도를 만든 뒤)에도 올 수 있다.
 * 그때도 알 수 있게 실패 여부와 구독자를 모듈에 둔다.
 */
let authFailed = false;
const authFailureListeners = new Set<(reason: string) => void>();

/**
 * 네이버 지도를 못 쓰게 된 것(인증 실패, SDK 호출 오류)을 구독한다. 이유 문구를 넘긴다.
 * 인증이 이미 실패했으면 바로 부른다. 구독 해제 함수를 돌려준다.
 */
export function onNaverAuthFailure(cb: (reason: string) => void): () => void {
  if (authFailed) {
    cb(NAVER_AUTH_FAILED_MESSAGE);
    return () => {};
  }
  authFailureListeners.add(cb);
  return () => authFailureListeners.delete(cb);
}

/** 지도를 쓰다가 SDK 호출이 터졌을 때: 구독자에게 알려 간이 지도로 바꾸게 한다 (다음 로딩은 막지 않는다) */
function reportNaverBroken(reason: string): void {
  for (const cb of [...authFailureListeners]) cb(reason);
  authFailureListeners.clear();
}

/** 테스트용: 모듈 상태 초기화 */
export function resetNaverMapsLoader(): void {
  loading = null;
  authFailed = false;
  authFailureListeners.clear();
}

/** SDK 스크립트 주소. GL 지도를 쓰면 `submodules=gl` 을 붙인다 */
export function naverMapsScriptUrl(clientId: string, gl: boolean = NAVER_MAP_SDK.gl): string {
  const base = `${NAVER_MAP_SDK.url}?${NAVER_MAP_SDK.keyParam}=${encodeURIComponent(clientId)}`;
  return gl ? `${base}&submodules=gl` : base;
}

/** SDK 스크립트를 한 번만 불러온다. 인증 실패·시간 초과면 reject */
export function loadNaverMaps(clientId: string): Promise<NaverMaps> {
  if (typeof window === "undefined") return Promise.reject(new Error("브라우저에서만 지도를 불러올 수 있어요."));
  if (authFailed) return Promise.reject(new Error(NAVER_AUTH_FAILED_MESSAGE));
  if (window.naver?.maps) return Promise.resolve(window.naver.maps);
  if (loading) return loading;
  loading = new Promise<NaverMaps>((resolve, reject) => {
    let settled = false;
    const fail = (msg: string) => {
      loading = null;
      if (settled) return;
      settled = true;
      reject(new Error(msg));
    };
    const timer = setTimeout(() => fail("지도를 불러오는 데 시간이 너무 걸려요."), NAVER_MAP_SDK.loadTimeoutMs);
    window.navermap_authFailure = () => {
      clearTimeout(timer);
      authFailed = true;
      fail(NAVER_AUTH_FAILED_MESSAGE);
      reportNaverBroken(NAVER_AUTH_FAILED_MESSAGE);
    };
    const script = document.createElement("script");
    script.src = naverMapsScriptUrl(clientId);
    script.async = true;
    script.onload = () => {
      clearTimeout(timer);
      if (window.naver?.maps) {
        settled = true;
        resolve(window.naver.maps);
      } else fail("네이버 지도 SDK를 불러오지 못했어요.");
    };
    script.onerror = () => {
      clearTimeout(timer);
      fail("네이버 지도 SDK를 불러오지 못했어요.");
    };
    document.head.appendChild(script);
  });
  return loading;
}

export class NaverMapAdapter implements MapAdapter {
  private readonly maps: NaverMaps;
  private readonly map: NaverMaps;
  private readonly routes = new Map<string, NaverMaps>();
  /** 옆으로 옮긴 경로(offsetPx)를 줌이 바뀔 때 다시 계산하려고 원래 경로·스타일을 둔다 */
  private readonly routeInput = new Map<string, { path: LngLat[]; style: RouteStyle }>();
  private stopZoomRedraw: () => void = () => {};
  private readonly markers = new Map<string, { marker: NaverMaps; listener?: NaverMaps }>();
  private popup: NaverMaps | null = null;

  constructor(maps: NaverMaps, container: HTMLElement, center: LngLat = [126.978, 37.5665]) {
    this.maps = maps;
    const options = {
      center: this.latLng(center),
      zoom: 13, // 래스터 줌 기준
      scaleControl: false,
      mapDataControl: false,
      logoControlOptions: { position: maps.Position.BOTTOM_LEFT },
      zoomControl: false,
    };
    const { map, gl } = NaverMapAdapter.createMap(maps, container, options);
    this.map = map;
    this.zoomShift = gl ? 1 : 0;
    // px 간격이 줌과 상관없이 유지되게 다시 그린다.
    // GL 지도는 손가락을 움직이는 동안 소수 줌으로 계속 바뀌므로 화면 한 프레임에 한 번만 다시 그린다.
    this.stopZoomRedraw = this.onZoomChange(() => this.scheduleOffsetRedraw());
  }

  /** GL(소수 줌) 지도로 만들고, 안 되면 예전 래스터 지도로 만든다 */
  private static createMap(
    maps: NaverMaps,
    container: HTMLElement,
    options: { zoom: number } & Record<string, unknown>,
  ): { map: NaverMaps; gl: boolean } {
    if (NAVER_MAP_SDK.gl) {
      try {
        // GL 줌은 같은 축척의 래스터 줌보다 1 작다
        return { map: new maps.Map(container, { ...options, zoom: options.zoom - 1, gl: true }), gl: true };
      } catch (e) {
        console.warn("[NaverMapAdapter] GL 지도를 만들지 못해 일반 지도로 바꿉니다.", e);
        container.replaceChildren();
      }
    }
    return { map: new maps.Map(container, options), gl: false };
  }

  private redrawFrame: number | null = null;
  /**
   * GL 지도의 줌은 같은 축척의 래스터 줌보다 1 작다(512px 타일, 네이버 GL 안내).
   * 경로를 옆으로 옮기는 px→m 계산(`metersPerPixel`)은 256px 래스터 줌 기준이라 GL이면 1을 더한다.
   */
  private zoomShift = 0;

  private scheduleOffsetRedraw(): void {
    if (this.redrawFrame !== null) return;
    const run = () => {
      this.redrawFrame = null;
      if (this.broken) return;
      for (const [id, r] of this.routeInput) if (r.style.offsetPx) this.drawRoute(id, r.path, r.style);
    };
    if (typeof requestAnimationFrame === "function") this.redrawFrame = requestAnimationFrame(run);
    else run();
  }

  /** 한 번이라도 SDK 호출이 터지면 이 지도는 더 쓰지 않는다 (인증 실패한 지도는 호출마다 오류가 날 수 있다) */
  private broken = false;
  /** 치우는 중에는 오류를 알리지 않는다 (이미 바꾸는 중이거나 화면에서 내려가는 중) */
  private destroying = false;

  /**
   * SDK 호출을 감싼다. 오류가 화면 전체를 깨뜨리지 않게 삼키고, 간이 지도로 바꾸라고 알린다.
   * React 효과 안에서 던진 오류는 페이지 전체를 오류 화면으로 바꾸기 때문이다.
   */
  private guard<T>(fn: () => T, fallback: T): T {
    if (this.broken) return fallback;
    try {
      return fn();
    } catch (e) {
      this.broken = true;
      console.error("[NaverMapAdapter]", e);
      if (!this.destroying) reportNaverBroken(`네이버 지도 오류: ${e instanceof Error ? e.message : String(e)}.`);
      return fallback;
    }
  }

  private latLng([lng, lat]: LngLat) {
    return new this.maps.LatLng(lat, lng);
  }

  drawRoute(id: string, path: LngLat[], style: RouteStyle): void {
    if (this.broken) return;
    this.routeInput.set(id, { path, style });
    const shown = style.offsetPx ? offsetLngLatPath(path, style.offsetPx, this.getZoom() + this.zoomShift) : path;
    const opts = {
      path: this.guard(() => shown.map((p) => this.latLng(p)), []),
      strokeColor: style.color,
      strokeWeight: style.width,
      strokeOpacity: style.opacity,
      strokeLineCap: "round",
      strokeLineJoin: "round",
      zIndex: style.zIndex,
    };
    this.guard(() => {
      const existing = this.routes.get(id);
      if (existing) existing.setOptions(opts);
      else this.routes.set(id, new this.maps.Polyline({ map: this.map, ...opts }));
    }, undefined);
  }

  removeRoute(id: string): void {
    const r = this.routes.get(id);
    this.routes.delete(id);
    this.routeInput.delete(id);
    this.guard(() => r?.setMap(null), undefined);
  }

  addMarker(id: string, position: LngLat, opts: MarkerOptions): void {
    this.removeMarker(id);
    this.guard(() => this.createMarker(id, position, opts), undefined);
  }

  private createMarker(id: string, position: LngLat, opts: MarkerOptions): void {
    const marker = new this.maps.Marker({
      map: this.map,
      position: this.latLng(position),
      title: opts.title,
      zIndex: opts.zIndex ?? 100,
      clickable: Boolean(opts.onClick),
      icon: { content: opts.html, anchor: new this.maps.Point(opts.anchor[0], opts.anchor[1]) },
    });
    const listener = opts.onClick ? this.maps.Event.addListener(marker, "click", opts.onClick) : undefined;
    this.markers.set(id, { marker, listener });
  }

  removeMarker(id: string): void {
    const m = this.markers.get(id);
    if (!m) return;
    this.markers.delete(id);
    this.guard(() => {
      if (m.listener) this.maps.Event.removeListener(m.listener);
      m.marker.setMap(null);
    }, undefined);
  }

  fitBounds(points: LngLat[], paddingPx = 40): void {
    const b = boundsOf(points);
    if (!b) return;
    this.guard(() => {
      const bounds = new this.maps.LatLngBounds(this.latLng(b[0]), this.latLng(b[1]));
      this.map.fitBounds(bounds, { top: paddingPx, right: paddingPx, bottom: paddingPx, left: paddingPx });
    }, undefined);
  }

  panTo(position: LngLat): void {
    this.guard(() => this.map.panTo(this.latLng(position)), undefined);
  }

  openPopup(position: LngLat, content: HTMLElement): void {
    this.closePopup();
    this.guard(() => {
      this.popup = new this.maps.InfoWindow({
        content,
        borderWidth: 0,
        backgroundColor: "transparent",
        disableAnchor: true,
        pixelOffset: new this.maps.Point(0, -12),
      });
      this.popup.open(this.map, this.latLng(position));
    }, undefined);
  }

  closePopup(): void {
    const popup = this.popup;
    this.popup = null;
    this.guard(() => popup?.close(), undefined);
  }

  get zoomOffset(): number {
    return this.zoomShift;
  }

  getZoom(): number {
    return this.guard(() => this.map.getZoom() as number, 13);
  }

  onZoomChange(cb: (zoom: number) => void): () => void {
    const l = this.guard(() => this.maps.Event.addListener(this.map, "zoom_changed", () => cb(this.getZoom())), null);
    return () => {
      if (l) this.guard(() => this.maps.Event.removeListener(l), undefined);
    };
  }

  private traffic: NaverMaps | null = null;

  /**
   * 실시간 교통 레이어. guard() 를 쓰지 않는다: 레이어만 실패한 것이라 지도 전체를 간이 지도로 바꾸지 않는다.
   */
  setTrafficLayer(on: boolean): boolean {
    if (this.broken) return false;
    try {
      if (on) {
        if (typeof this.maps.TrafficLayer !== "function") throw new Error("TrafficLayer 없음");
        this.traffic ??= new this.maps.TrafficLayer({ interval: NAVER_TRAFFIC_LAYER.intervalMs });
        this.traffic.setMap(this.map);
      } else if (this.traffic) {
        this.traffic.endAutoRefresh?.();
        this.traffic.setMap(null);
        this.traffic = null;
      }
      return true;
    } catch (e) {
      console.warn("[NaverMapAdapter] 실시간 교통을 표시하지 못했어요.", e);
      try {
        this.traffic?.setMap(null);
      } catch {
        // 이미 깨진 레이어
      }
      this.traffic = null;
      return !on;
    }
  }

  destroy(): void {
    this.destroying = true;
    if (this.traffic) this.setTrafficLayer(false);
    this.stopZoomRedraw();
    if (this.redrawFrame !== null && typeof cancelAnimationFrame === "function") cancelAnimationFrame(this.redrawFrame);
    this.redrawFrame = null;
    this.closePopup();
    for (const id of [...this.markers.keys()]) this.removeMarker(id);
    for (const id of [...this.routes.keys()]) this.removeRoute(id);
    try {
      this.map.destroy?.();
    } catch {
      // 인증 실패한 지도는 정리 중 오류가 날 수 있다
    }
    this.broken = true;
  }
}
