/**
 * 네이버 Dynamic Map(Web) JS SDK 구현. SDK를 직접 부르는 곳은 이 파일뿐이다.
 * 필요한 SDK 기능만 최소 타입으로 선언한다.
 */
import { NAVER_MAP_SDK } from "@/lib/config";
import type { LngLat } from "@/lib/types";
import { boundsOf, type MapAdapter, type MarkerOptions, type RouteStyle } from "./MapAdapter";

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
const authFailureListeners = new Set<() => void>();

/** 네이버 지도 인증 실패를 구독한다. 이미 실패했으면 바로 부른다. 구독 해제 함수를 돌려준다. */
export function onNaverAuthFailure(cb: () => void): () => void {
  if (authFailed) {
    cb();
    return () => {};
  }
  authFailureListeners.add(cb);
  return () => authFailureListeners.delete(cb);
}

/** 테스트용: 모듈 상태 초기화 */
export function resetNaverMapsLoader(): void {
  loading = null;
  authFailed = false;
  authFailureListeners.clear();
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
      for (const cb of [...authFailureListeners]) cb();
      authFailureListeners.clear();
    };
    const script = document.createElement("script");
    script.src = `${NAVER_MAP_SDK.url}?${NAVER_MAP_SDK.keyParam}=${encodeURIComponent(clientId)}`;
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
  private readonly markers = new Map<string, { marker: NaverMaps; listener?: NaverMaps }>();
  private popup: NaverMaps | null = null;

  constructor(maps: NaverMaps, container: HTMLElement, center: LngLat = [126.978, 37.5665]) {
    this.maps = maps;
    this.map = new maps.Map(container, {
      center: this.latLng(center),
      zoom: 13,
      scaleControl: false,
      mapDataControl: false,
      logoControlOptions: { position: maps.Position.BOTTOM_LEFT },
      zoomControl: false,
    });
  }

  private latLng([lng, lat]: LngLat) {
    return new this.maps.LatLng(lat, lng);
  }

  drawRoute(id: string, path: LngLat[], style: RouteStyle): void {
    const opts = {
      path: path.map((p) => this.latLng(p)),
      strokeColor: style.color,
      strokeWeight: style.width,
      strokeOpacity: style.opacity,
      strokeLineCap: "round",
      strokeLineJoin: "round",
      zIndex: style.zIndex,
    };
    const existing = this.routes.get(id);
    if (existing) existing.setOptions(opts);
    else this.routes.set(id, new this.maps.Polyline({ map: this.map, ...opts }));
  }

  removeRoute(id: string): void {
    this.routes.get(id)?.setMap(null);
    this.routes.delete(id);
  }

  addMarker(id: string, position: LngLat, opts: MarkerOptions): void {
    this.removeMarker(id);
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
    if (m.listener) this.maps.Event.removeListener(m.listener);
    m.marker.setMap(null);
    this.markers.delete(id);
  }

  fitBounds(points: LngLat[], paddingPx = 40): void {
    const b = boundsOf(points);
    if (!b) return;
    const bounds = new this.maps.LatLngBounds(this.latLng(b[0]), this.latLng(b[1]));
    this.map.fitBounds(bounds, { top: paddingPx, right: paddingPx, bottom: paddingPx, left: paddingPx });
  }

  openPopup(position: LngLat, content: HTMLElement): void {
    this.closePopup();
    this.popup = new this.maps.InfoWindow({
      content,
      borderWidth: 0,
      backgroundColor: "transparent",
      disableAnchor: true,
      pixelOffset: new this.maps.Point(0, -12),
    });
    this.popup.open(this.map, this.latLng(position));
  }

  closePopup(): void {
    this.popup?.close();
    this.popup = null;
  }

  getZoom(): number {
    return this.map.getZoom();
  }

  onZoomChange(cb: (zoom: number) => void): () => void {
    const l = this.maps.Event.addListener(this.map, "zoom_changed", () => cb(this.map.getZoom()));
    return () => this.maps.Event.removeListener(l);
  }

  destroy(): void {
    this.closePopup();
    for (const id of [...this.markers.keys()]) this.removeMarker(id);
    for (const id of [...this.routes.keys()]) this.removeRoute(id);
    try {
      this.map.destroy?.();
    } catch {
      // 인증 실패한 지도는 정리 중 오류가 날 수 있다
    }
  }
}
