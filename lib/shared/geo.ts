/**
 * 좌표 변환 · 경로 샘플링 · 거리 계산.
 * 내부 좌표는 항상 WGS84 [lng, lat]. KATEC 변환은 이 파일에서만 한다.
 */
import { along, distance, length, lineOffset, lineString, nearestPointOnLine, point, pointToLineDistance } from "@turf/turf";
import proj4 from "proj4";
import { KATEC_PROJ, STATION_SEARCH } from "@/lib/shared/config";
import type { LngLat } from "@/lib/shared/types";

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
  /** 가장 가까운 선분 path[i]~path[i+1] 의 i */
  segmentIndex: number;
  /** 진행 방향 기준 어느 쪽인지 (우측통행: 오른쪽이면 차를 돌리지 않고 들를 수 있다) */
  side: "left" | "right";
}

/** 한 점이 경로에서 얼마나 떨어져 있고, 경로상 어디쯤인지 */
export function positionOnRoute(target: LngLat, path: LngLat[]): RoutePosition {
  assertPath(path);
  const line = lineString(path);
  const pt = point(target);
  const nearest = nearestPointOnLine(line, pt, { units: "meters" });
  const segmentIndex = Math.min(nearest.properties.index as number, path.length - 2);
  return {
    distFromRouteM: pointToLineDistance(pt, line, { units: "meters" }),
    distAlongRouteM: nearest.properties.totalDistance,
    segmentIndex,
    side: sideOf(target, path[segmentIndex], path[segmentIndex + 1]),
  };
}

/**
 * 경로의 모든 선분에 대한 위치 (평면 근사). 경유지에 들렀다 같은 길로 되돌아오면 한 지점 옆을 경로가
 * 두 번(반대 방향으로) 지나는데, 가장 가까운 선분 하나만 보면 돌아오는 쪽에서 "왼쪽"으로 잘못 빠질 수 있어
 * 다른 지나감도 함께 본다.
 */
export function segmentPositions(target: LngLat, path: LngLat[]): RoutePosition[] {
  assertPath(path);
  const R = 6_371_008.8;
  const rad = Math.PI / 180;
  const kx = Math.cos(target[1] * rad) * R * rad;
  const ky = R * rad;
  const out: RoutePosition[] = [];
  let along = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const ax = (a[0] - target[0]) * kx;
    const ay = (a[1] - target[1]) * ky;
    const dx = (b[0] - a[0]) * kx;
    const dy = (b[1] - a[1]) * ky;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const len = Math.sqrt(len2);
    out.push({
      distFromRouteM: Math.hypot(px, py),
      distAlongRouteM: along + t * len,
      segmentIndex: i,
      side: sideOf(target, a, b),
    });
    along += len;
  }
  return out;
}

/**
 * 경유지들의 경로상 위치 (m), 요청한 순서대로. 경로가 한 경유지 옆을 여러 번 지나면
 * 앞 경유지보다 뒤에서 처음 가장 가깝게 지나는 곳을 그 경유지에 들르는 지점으로 본다.
 */
export function waypointAlongs(waypoints: LngLat[], path: LngLat[], toleranceM = 30): number[] {
  let prev = 0;
  return waypoints.map((w) => {
    const after = segmentPositions(w, path).filter((p) => p.distAlongRouteM >= prev);
    if (after.length === 0) return prev;
    const best = Math.min(...after.map((p) => p.distFromRouteM));
    prev = after.find((p) => p.distFromRouteM <= best + toleranceM)!.distAlongRouteM;
    return prev;
  });
}

/**
 * 한 경로에 여러 점의 위치를 빠르게 잰다 (positionOnRoute 와 같은 값, 평면 근사 + 격자).
 * 긴 경로(수천 점)에 주유소가 수백~수천 곳이면 turf 로 점마다 전체 경로를 훑는 데 10초가 넘게 걸려서
 * (2026-11-27 사용자 "주유소 보기 10초 이상", 헬리오시티→안동역 실측 8초), 경로를 한 번 격자에 넣고
 * 가까운 선분만 본다. withinM 보다 먼 점은 null. 500m 안 거리에서 turf 와의 차이는 1m 미만.
 */
export function routeLocator(path: LngLat[], withinM: number): (p: LngLat) => RoutePosition | null {
  assertPath(path);
  const rad = Math.PI / 180;
  const ky = 6_371_008.8 * rad;
  const kx = Math.cos(path[0][1] * rad) * ky;
  // 근사 오차(경로가 길면 위도에 따라 kx 가 달라짐)를 덮도록 격자는 넉넉히 넣고, 거리는 점마다 그 위도로 다시 잰다
  const reach = withinM * 1.2 + 50;
  const cell = Math.max(reach, 500);
  const startAlong: number[] = [0];
  for (let i = 0; i < path.length - 1; i++) startAlong.push(startAlong[i] + distance(path[i], path[i + 1], { units: "meters" }));
  const key = (cx: number, cy: number) => `${cx},${cy}`;
  // 격자는 처음 잴 때 만든다 (주유소가 없으면 만들지 않음)
  let grid: Map<string, number[]> | null = null;
  const build = () => {
    const g = new Map<string, number[]>();
    for (let i = 0; i < path.length - 1; i++) {
      const ax = path[i][0] * kx, ay = path[i][1] * ky, bx = path[i + 1][0] * kx, by = path[i + 1][1] * ky;
      // 선분을 따라 반 칸 간격으로 지나는 칸과 그 둘레 한 칸에만 넣는다. 바운딩 박스를 통째로 채우면
      // 긴 대각선 선분 하나로 칸이 수백만 개가 된다 (2026-11-27 Codex 리뷰). 찾을 때도 둘레 한 칸까지 본다
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2)));
      for (let k = 0; k <= steps; k++) {
        const cx = Math.floor((ax + ((bx - ax) * k) / steps) / cell);
        const cy = Math.floor((ay + ((by - ay) * k) / steps) / cell);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const c = key(cx + ox, cy + oy);
            const list = g.get(c);
            if (!list) g.set(c, [i]);
            else if (list[list.length - 1] !== i) list.push(i);
          }
        }
      }
    }
    return g;
  };
  return (target: LngLat) => {
    grid ??= build();
    const px = Math.floor((target[0] * kx) / cell);
    const py = Math.floor((target[1] * ky) / cell);
    const segs = new Set<number>();
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) for (const i of grid.get(key(px + ox, py + oy)) ?? []) segs.add(i);
    if (segs.size === 0) return null;
    // 점의 위도 기준 평면 (segmentPositions 와 같은 근사)
    const lx = Math.cos(target[1] * rad) * ky;
    let best = -1, bestD = Infinity, bestT = 0;
    for (const i of segs) {
      const a = path[i], b = path[i + 1];
      const ax = (a[0] - target[0]) * lx, ay = (a[1] - target[1]) * ky;
      const dx = (b[0] - a[0]) * lx, dy = (b[1] - a[1]) * ky;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < bestD || (d === bestD && i < best)) {
        best = i;
        bestD = d;
        bestT = t;
      }
    }
    if (best < 0 || bestD > withinM) return null;
    const a = path[best], b = path[best + 1];
    const onLine: LngLat = [a[0] + (b[0] - a[0]) * bestT, a[1] + (b[1] - a[1]) * bestT];
    return {
      distFromRouteM: bestD,
      distAlongRouteM: startAlong[best] + distance(a, onLine, { units: "meters" }),
      segmentIndex: best,
      side: sideOf(target, a, b),
    };
  };
}

/** a→b 진행 방향 기준으로 p 가 어느 쪽인지 (짧은 거리라 평면 근사) */
export function sideOf(p: LngLat, a: LngLat, b: LngLat): "left" | "right" {
  const kx = Math.cos((a[1] * Math.PI) / 180);
  const cross = (b[0] - a[0]) * kx * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) * kx;
  return cross > 0 ? "left" : "right";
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

/** 좌표를 cacheCoordDecimals(3자리)로 반올림할 때 움직이는 최대 거리 (위도 33~39도에서 약 71m) */
const ROUND_SHIFT_M = 75;

export interface CoverOptions {
  /** 중심점 하나가 덮는 샘플 반경 (= 조회 반경 - 경로에서 허용 거리 - 샘플 간격/2) */
  coverRadiusM?: number;
  stepM?: number;
  maxCenters?: number;
}

/**
 * 여러 경로를 함께 덮는 조회 중심점 (M7, 오피넷 호출 절약).
 * 경로를 stepM 간격으로 걸으며 아직 덮이지 않은 샘플을 만나면, 그 샘플에서 coverRadiusM(반올림 여유만큼 덜) 앞의 경로 위에 중심점을 둔다.
 * 샘플 사이의 점은 가까운 샘플에서 stepM/2 안이므로 경로 위 모든 점이 중심점 (조회 반경 - 경로 허용 거리) 안에 든다.
 * 직선거리 ≤ 경로거리이므로 그 중심점은 뒤쪽 점을 반드시 덮는다. 두 경로가 겹치는 구간은 중심점을 함께 쓴다.
 * 중심점이 maxCenters 를 넘으면 고르게 골라내고 partial=true (일부 구간만 조회).
 */
export function coverCenters(
  paths: LngLat[][],
  {
    stepM = STATION_SEARCH.coverStepM,
    // 샘플 사이의 점은 가장 가까운 샘플에서 경로로 stepM/2 안이므로, 샘플을 그만큼 더 안쪽까지 덮어야 한다
    coverRadiusM = STATION_SEARCH.searchRadiusM - STATION_SEARCH.maxDistFromRouteM - stepM / 2,
    maxCenters = STATION_SEARCH.maxCenters,
  }: CoverOptions = {},
): { centers: LngLat[]; partial: boolean } {
  // 중심점은 캐시 키와 같은 반올림 좌표로 둔다 (실제로 조회하는 좌표). 반올림으로 움직이는 거리만큼 안쪽에 둔다
  const place = (line: ReturnType<typeof lineString>, t: number) =>
    roundCoord(along(line, t, { units: "meters" }).geometry.coordinates as LngLat);
  const centers: LngLat[] = [];
  const covered = (p: LngLat) => centers.some((c) => distance(point(c), point(p), { units: "meters" }) <= coverRadiusM);
  for (const path of paths) {
    assertPath(path);
    const line = lineString(path);
    const total = length(line, { units: "meters" });
    for (let t = 0; ; t = Math.min(t + stepM, total)) {
      const p = along(line, t, { units: "meters" }).geometry.coordinates as LngLat;
      if (!covered(p)) centers.push(place(line, Math.min(t + coverRadiusM - ROUND_SHIFT_M, total)));
      if (t >= total) break;
    }
  }
  if (centers.length <= maxCenters) return { centers, partial: false };
  const picked = Array.from({ length: maxCenters }, (_, i) => centers[Math.round((i * (centers.length - 1)) / (maxCenters - 1))]);
  return { centers: picked, partial: true };
}

/** 같은 길로 볼 방향 차이 한도 (cos 30°) */
const ALONGSIDE_MIN_COS = Math.cos(Math.PI / 6);

/**
 * path 의 선분마다, other 의 표시된 선분(spans) 중 같은 방향으로 withinM 안을 지나는 것이 있는지.
 * 한 경로에서만 알 수 있는 도로 정보(자동차전용도로 등)를 같은 길을 지나는 다른 경로에 옮길 때 쓴다 (평면 근사).
 */
export function segmentsAlongside(path: LngLat[], other: LngLat[], spans: { from: number; to: number }[], withinM: number): boolean[] {
  const out: boolean[] = new Array(Math.max(0, path.length - 1)).fill(false);
  if (path.length < 2 || spans.length === 0) return out;
  const R = 6_371_008.8;
  const rad = Math.PI / 180;
  const ky = R * rad;
  const kx = Math.cos(path[0][1] * rad) * ky;
  const xy = ([lng, lat]: LngLat): [number, number] => [lng * kx, lat * ky];
  // 다른 경로의 표시된 선분을 격자에 넣어 가까운 것만 본다. 겹치는 구간이 와도 선분은 한 번만 넣는다
  const flagged = new Uint8Array(Math.max(0, other.length - 1));
  for (const { from, to } of spans) for (let i = Math.max(0, from); i < Math.min(to, flagged.length); i++) flagged[i] = 1;
  const cell = 200;
  const grid = new Map<string, [number, number, number, number][]>();
  for (let i = 0; i < flagged.length; i++) {
    if (!flagged[i]) continue;
    const [ax, ay] = xy(other[i]);
    const [bx, by] = xy(other[i + 1]);
    const seg: [number, number, number, number] = [ax, ay, bx, by];
    // 선분을 따라 반 칸 간격으로 지나는 칸에만 넣는다 (긴 대각선 선분이 바운딩 박스 전체를 채우지 않게)
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2)));
    const cells = new Set<string>();
    for (let k = 0; k <= steps; k++) {
      cells.add(`${Math.floor((ax + ((bx - ax) * k) / steps) / cell)},${Math.floor((ay + ((by - ay) * k) / steps) / cell)}`);
    }
    for (const c of cells) {
      const list = grid.get(c);
      if (list) list.push(seg);
      else grid.set(c, [seg]);
    }
  }
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay] = xy(path[i]);
    const [bx, by] = xy(path[i + 1]);
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    const dx = bx - ax;
    const dy = by - ay;
    if (dx === 0 && dy === 0) continue;
    const cx = Math.floor(mx / cell);
    const cy = Math.floor(my / cell);
    const near = [-1, 0, 1].flatMap((ox) => [-1, 0, 1].flatMap((oy) => grid.get(`${cx + ox},${cy + oy}`) ?? []));
    out[i] = near.some(([sx, sy, ex, ey]) => {
      const ux = ex - sx;
      const uy = ey - sy;
      // 같은 길을 따라가는 것만: 방향이 거의 나란해야 한다 (비스듬히 가로지르는 일반도로는 아님)
      if (ux * dx + uy * dy < ALONGSIDE_MIN_COS * Math.hypot(ux, uy) * Math.hypot(dx, dy)) return false;
      const len2 = ux * ux + uy * uy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((mx - sx) * ux + (my - sy) * uy) / len2));
      return Math.hypot(sx + t * ux - mx, sy + t * uy - my) <= withinM;
    });
  }
  return out;
}
