/**
 * 좌표 변환 · 경로 샘플링 · 거리 계산.
 * 내부 좌표는 항상 WGS84 [lng, lat]. KATEC 변환은 이 파일에서만 한다.
 */
import { along, length, lineOffset, lineString, nearestPointOnLine, point, pointToLineDistance } from "@turf/turf";
import proj4 from "proj4";
import { KATEC_PROJ, STATION_SEARCH } from "@/lib/config";
import type { LngLat } from "@/lib/types";

const WGS84 = "EPSG:4326";

/** KATEC [x, y] (m) */
export type KatecXY = [number, number];

export function wgs84ToKatec([lng, lat]: LngLat): KatecXY {
  const [x, y] = proj4(WGS84, KATEC_PROJ.def, [lng, lat]);
  return [x, y];
}

export function katecToWgs84([x, y]: KatecXY): LngLat {
  const [lng, lat] = proj4(KATEC_PROJ.def, WGS84, [x, y]);
  return [lng, lat];
}

function assertPath(path: LngLat[]): void {
  if (path.length < 2) throw new Error("경로는 좌표가 2개 이상이어야 합니다.");
}

/** 경로 전체 길이 (m) */
export function pathLengthM(path: LngLat[]): number {
  assertPath(path);
  return length(lineString(path), { units: "meters" });
}

export interface SampleOptions {
  intervalM?: number;
  maxPoints?: number;
}

/**
 * 경로를 따라 일정 간격으로 샘플점을 만든다 (출발점·도착점 포함).
 * 기본 3km 간격이며, 점이 maxPoints를 넘으면 간격을 늘려 maxPoints 이하로 맞춘다 (DESIGN 3.3).
 */
export function samplePath(
  path: LngLat[],
  { intervalM = STATION_SEARCH.sampleIntervalM, maxPoints = STATION_SEARCH.maxSamplePoints }: SampleOptions = {},
): LngLat[] {
  assertPath(path);
  if (intervalM <= 0) throw new Error("intervalM은 0보다 커야 합니다.");
  if (maxPoints < 2) throw new Error("maxPoints는 2 이상이어야 합니다.");

  const line = lineString(path);
  const total = length(line, { units: "meters" });
  if (total === 0) return [path[0]];

  const interval = Math.max(intervalM, total / (maxPoints - 1));
  const segments = Math.ceil(total / interval - 1e-9);
  const points: LngLat[] = [];
  for (let i = 0; i < segments; i++) {
    points.push(along(line, i * interval, { units: "meters" }).geometry.coordinates as LngLat);
  }
  points.push(path[path.length - 1]);
  return points;
}

export interface RoutePosition {
  /** 경로까지 수직거리 (m) */
  distFromRouteM: number;
  /** 출발지 기준 경로상 위치 (m) */
  distAlongRouteM: number;
}

/** 한 점이 경로에서 얼마나 떨어져 있고, 경로상 어디쯤인지 */
export function positionOnRoute(target: LngLat, path: LngLat[]): RoutePosition {
  assertPath(path);
  const line = lineString(path);
  const pt = point(target);
  const nearest = nearestPointOnLine(line, pt, { units: "meters" });
  return {
    distFromRouteM: pointToLineDistance(pt, line, { units: "meters" }),
    distAlongRouteM: nearest.properties.totalDistance,
  };
}

/**
 * 경로를 진행 방향 기준으로 옆으로 평행 이동한다 (양수 = 오른쪽).
 * 두 경로가 겹치는 구간을 둘 다 보이게 그릴 때 사용.
 */
export function offsetPath(path: LngLat[], offsetM: number): LngLat[] {
  assertPath(path);
  if (offsetM === 0) return path.map(([lng, lat]) => [lng, lat]);
  return lineOffset(lineString(path), offsetM, { units: "meters" }).geometry.coordinates as LngLat[];
}

/** 캐시 키용 좌표 반올림 (DESIGN 3.3: 소수 3자리) */
export function roundCoord(
  [lng, lat]: LngLat,
  decimals: number = STATION_SEARCH.cacheCoordDecimals,
): LngLat {
  const f = 10 ** decimals;
  return [Math.round(lng * f) / f, Math.round(lat * f) / f];
}
