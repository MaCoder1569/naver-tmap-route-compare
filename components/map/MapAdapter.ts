/**
 * 지도 SDK 추상화 (DESIGN 3.2). 컴포넌트는 이 인터페이스만 쓰고 SDK를 직접 부르지 않는다.
 * 약관 문제 등으로 지도 엔진을 바꿀 때는 구현체만 교체한다.
 */
import type { LngLat } from "@/lib/types";

export interface RouteStyle {
  color: string;
  /** 선 굵기 (px) */
  width: number;
  opacity: number;
  zIndex: number;
}

export interface MarkerOptions {
  /** 마커 모양 (HTML 문자열) */
  html: string;
  /** html 안에서 좌표에 맞출 지점 (px, 왼쪽 위 기준) */
  anchor: [number, number];
  zIndex?: number;
  title?: string;
  onClick?: () => void;
}

export interface MapAdapter {
  /** 같은 id 로 다시 부르면 경로·스타일을 바꾼다 */
  drawRoute(id: string, path: LngLat[], style: RouteStyle): void;
  removeRoute(id: string): void;
  /** 같은 id 로 다시 부르면 위치·모양을 바꾼다 */
  addMarker(id: string, position: LngLat, opts: MarkerOptions): void;
  removeMarker(id: string): void;
  fitBounds(points: LngLat[], paddingPx?: number): void;
  /** content 는 React portal 등으로 채운 DOM 요소 */
  openPopup(position: LngLat, content: HTMLElement): void;
  closePopup(): void;
  getZoom(): number;
  /** 줌이 바뀔 때마다 호출. 반환 함수로 해제 */
  onZoomChange(cb: (zoom: number) => void): () => void;
  destroy(): void;
}

/** 여러 점의 경계 [[minLng, minLat], [maxLng, maxLat]] */
export function boundsOf(points: LngLat[]): [LngLat, LngLat] | null {
  if (points.length === 0) return null;
  let [minLng, minLat] = points[0];
  let [maxLng, maxLat] = points[0];
  for (const [lng, lat] of points) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}
