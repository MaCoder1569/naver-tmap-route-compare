/**
 * 지도 SDK 추상화 (DESIGN 3.2). 컴포넌트는 이 인터페이스만 쓰고 SDK를 직접 부르지 않는다.
 * 약관 문제 등으로 지도 엔진을 바꿀 때는 구현체만 교체한다.
 */
import type { LngLat } from "@/lib/shared/types";

export interface RouteStyle {
  color: string;
  /** 선 굵기 (px) */
  width: number;
  opacity: number;
  zIndex: number;
  /**
   * 진행 방향 기준으로 선을 옆으로 옮길 거리 (화면 px, 양수 = 오른쪽).
   * 두 경로가 겹쳐도 나란히 보이게 한다. 줌이 바뀌어도 px 간격이 유지되도록 구현체가 다시 계산한다.
   */
  offsetPx?: number;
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
  /** 줌은 그대로 두고 이 점을 화면 가운데로 (CCTV 이전·다음) */
  panTo(position: LngLat): void;
  /** content 는 React portal 등으로 채운 DOM 요소 */
  openPopup(position: LngLat, content: HTMLElement): void;
  closePopup(): void;
  getZoom(): number;
  /** getZoom 에 더하면 256px 타일 기준 줌이 되는 값 (네이버 GL 지도는 1, 없으면 0). 화면 px ↔ m 계산용 */
  readonly zoomOffset?: number;
  /** 줌이 바뀔 때마다 호출. 반환 함수로 해제 */
  onZoomChange(cb: (zoom: number) => void): () => void;
  /**
   * 지도 전체 실시간 교통 표시를 켜고 끈다(네이버 TrafficLayer). 지원하지 않는 지도는 이 메서드가 없다.
   * 켜지 못하면 false (지도는 그대로 쓴다).
   */
  setTrafficLayer?(on: boolean): boolean;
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

type XY = [number, number];

/**
 * 평면 좌표(y 아래 방향 = 화면 좌표) 선을 진행 방향 오른쪽으로 d 만큼 평행 이동한다.
 * 점 개수는 그대로라 인덱스 기반 구간(혼잡도)도 그대로 쓸 수 있다. 꺾이는 점은 두 법선의 평균 방향으로
 * 옮기되, 급하게 꺾이는 곳에서 튀지 않게 2d 까지만 늘린다.
 */
export function offsetPolyline(pts: XY[], d: number): XY[] {
  if (d === 0 || pts.length < 2) return pts.map(([x, y]) => [x, y]);
  const normals: XY[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1][0] - pts[i][0];
    const dy = pts[i + 1][1] - pts[i][1];
    const len = Math.hypot(dx, dy) || 1;
    normals.push([-dy / len, dx / len]);
  }
  return pts.map(([x, y], i) => {
    const a = normals[Math.max(0, i - 1)];
    const b = normals[Math.min(normals.length - 1, i)];
    let nx = a[0] + b[0];
    let ny = a[1] + b[1];
    const nl = Math.hypot(nx, ny);
    if (nl < 1e-9) return [x + b[0] * d, y + b[1] * d];
    nx /= nl;
    ny /= nl;
    // 마이터 길이 = d / cos(반각), 최대 2d
    const cos = nx * b[0] + ny * b[1];
    const scale = Math.min(1 / Math.max(cos, 1e-6), 2);
    return [x + nx * d * scale, y + ny * d * scale];
  });
}

/** 웹 메르카토르 256px 타일 기준 1px 이 몇 m 인지 */
export function metersPerPixel(zoom: number, lat: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/** 경위도 경로를 화면 px 기준 거리만큼 옆으로 옮긴다 (줌에 따라 m 로 환산, 국지 평면 근사) */
export function offsetLngLatPath(path: LngLat[], offsetPx: number, zoom: number): LngLat[] {
  if (!offsetPx || path.length < 2) return path;
  const [lng0, lat0] = path[0];
  const mPerDegLat = 111_320;
  const mPerDegLng = mPerDegLat * Math.cos((lat0 * Math.PI) / 180);
  // x = 동쪽, y = 남쪽(화면처럼 아래가 +)
  const xy = path.map(([lng, lat]): XY => [(lng - lng0) * mPerDegLng, (lat0 - lat) * mPerDegLat]);
  const moved = offsetPolyline(xy, offsetPx * metersPerPixel(zoom, lat0));
  return moved.map(([x, y]): LngLat => [lng0 + x / mPerDegLng, lat0 - y / mPerDegLat]);
}
