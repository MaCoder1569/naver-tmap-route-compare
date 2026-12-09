/**
 * 경로 CCTV (서버 쪽): 화면의 경로(1~2개)를 덮는 격자 칸마다 ITS cctvInfo 를 고속도로·국도로 불러
 * 경로 가까이(CCTV_SEARCH.maxDistFromRouteM) 있는 것만 출발지부터 순서대로 돌려준다.
 */
import { CCTV_SEARCH } from "@/lib/shared/config";
import { TtlCache, type Clock } from "@/lib/server/cache";
import { normalizeItsCctv, type ItsCctv } from "@/lib/server/normalize";
import { TimeoutError, withTimeout } from "@/lib/route/routeService";
import { mapPool } from "@/lib/station/stationService";
import { routeLocator, roundCoord } from "@/lib/shared/geo";
import type { Cctv, LngLat, Provider } from "@/lib/shared/types";

export type CctvRoadType = (typeof CCTV_SEARCH.roadTypes)[number];
export type CctvProvider = (bbox: [LngLat, LngLat], roadType: CctvRoadType, signal: AbortSignal) => Promise<unknown>;

export interface CctvRequest {
  routes: { provider: Provider; path: LngLat[] }[];
}

export interface CctvResponse {
  cctvs: Cctv[];
  /** 일부 칸을 못 불렀거나(실패·칸 수 제한) 해서 빠진 구간이 있을 수 있다 */
  partial: boolean;
  fetchedAt: string;
}

/**
 * 경로들이 지나는 격자 칸 [cx, cy] (중복 없이, 경로 순서대로).
 * 선분이 칸 경계(경도·위도 선)를 넘는 지점을 모두 구해 그 사이마다 칸을 넣는다. 표본 점만 보면 대각선 선분이
 * 모서리를 스치는 칸을 빠뜨린다 (2026-12-08 Codex 리뷰)
 */
export function coverCells(paths: LngLat[][], cellDeg: number = CCTV_SEARCH.cellDeg): [number, number][] {
  const seen = new Set<string>();
  const out: [number, number][] = [];
  const add = ([lng, lat]: LngLat) => {
    const c: [number, number] = [Math.floor(lng / cellDeg), Math.floor(lat / cellDeg)];
    const k = c.join(",");
    if (seen.has(k)) return;
    seen.add(k);
    out.push(c);
  };
  /** a→b 에서 좌표 한 축이 칸 경계를 넘는 t (0<t<1) */
  const crossings = (a: number, b: number): number[] => {
    if (a === b) return [];
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const out: number[] = [];
    for (let k = Math.floor(lo / cellDeg) + 1; k * cellDeg < hi; k++) out.push((k * cellDeg - a) / (b - a));
    return out;
  };
  for (const path of paths) {
    path.forEach((p, i) => {
      add(p);
      const next = path[i + 1];
      if (!next) return;
      const ts = [0, ...crossings(p[0], next[0]), ...crossings(p[1], next[1]), 1].sort((x, y) => x - y);
      for (let k = 0; k < ts.length - 1; k++) {
        const t = (ts[k] + ts[k + 1]) / 2;
        add([p[0] + (next[0] - p[0]) * t, p[1] + (next[1] - p[1]) * t]);
      }
      add(next);
    });
  }
  return out;
}

/** n 개 중 max 개를 고르게 고른다 */
function pickEvenly<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  return Array.from({ length: max }, (_, i) => items[Math.floor((i * items.length) / max)]);
}

/** 칸 경계 상자. 경로가 칸 가장자리를 지날 때 옆 칸 CCTV 도 잡히게 판정 거리만큼 넓힌다 */
export function cellBounds([cx, cy]: [number, number], cellDeg: number = CCTV_SEARCH.cellDeg): [LngLat, LngLat] {
  const margin = (CCTV_SEARCH.maxDistFromRouteM * 1.5) / 111_000 / Math.cos((cy * cellDeg * Math.PI) / 180);
  return [
    [cx * cellDeg - margin, cy * cellDeg - margin],
    [(cx + 1) * cellDeg + margin, (cy + 1) * cellDeg + margin],
  ];
}

export function cctvId(c: Pick<ItsCctv, "lng" | "lat" | "name">): string {
  return `${roundCoord([c.lng, c.lat], 5).join(",")}:${c.name}`;
}

/** 받은 CCTV 중 경로 가까이 있는 것만, 처음 걸리는 경로의 출발지부터 순서대로 */
export function cctvsAlong(routes: CctvRequest["routes"], found: { cctv: ItsCctv; roadType: CctvRoadType }[]): Cctv[] {
  const locators = routes.map((r) => ({ provider: r.provider, locate: routeLocator(r.path, CCTV_SEARCH.maxDistFromRouteM) }));
  const byId = new Map<string, Cctv>();
  for (const { cctv, roadType } of found) {
    const id = cctvId(cctv);
    if (byId.has(id)) continue;
    const providers: Provider[] = [];
    let along: number | undefined;
    for (const { provider, locate } of locators) {
      const pos = locate([cctv.lng, cctv.lat]);
      if (!pos || pos.distFromRouteM > CCTV_SEARCH.maxDistFromRouteM) continue;
      providers.push(provider);
      along ??= pos.distAlongRouteM;
    }
    if (along === undefined) continue;
    byId.set(id, {
      id,
      name: cctv.name,
      position: [cctv.lng, cctv.lat],
      roadType,
      streamUrl: cctv.url,
      format: cctv.format,
      providers,
      distAlongRouteM: Math.round(along),
    });
  }
  return [...byId.values()].sort((a, b) => a.distAlongRouteM - b.distAlongRouteM);
}

export interface CctvServiceOptions {
  cache?: TtlCache<ItsCctv[]>;
  timeoutMs?: number;
  now?: Clock;
}

export function createCctvService(provider: CctvProvider, opts: CctvServiceOptions = {}) {
  const now = opts.now ?? Date.now;
  const cache = opts.cache ?? new TtlCache<ItsCctv[]>(CCTV_SEARCH.cacheTtlMs, now, 2_000);
  const timeoutMs = opts.timeoutMs ?? CCTV_SEARCH.timeoutMs;

  return async function findCctvs(req: CctvRequest): Promise<CctvResponse> {
    const all = coverCells(req.routes.map((r) => r.path));
    const cells = pickEvenly(all, CCTV_SEARCH.maxCells);
    const tasks = cells.flatMap((cell) => CCTV_SEARCH.roadTypes.map((roadType) => ({ cell, roadType })));
    const settled = await mapPool(tasks, CCTV_SEARCH.concurrency, ({ cell, roadType }) =>
      cache
        .getOrLoad(`${roadType}:${cell.join(",")}`, async () =>
          normalizeItsCctv(await withTimeout((s) => provider(cellBounds(cell), roadType, s), timeoutMs)),
        )
        .then((list) => list.map((cctv) => ({ cctv, roadType }))),
    );
    const ok = settled.filter((s): s is PromiseFulfilledResult<{ cctv: ItsCctv; roadType: CctvRoadType }[]> => s.status === "fulfilled");
    if (ok.length === 0 && settled.length > 0) {
      const first = settled[0] as PromiseRejectedResult;
      if (first.reason instanceof TimeoutError) {
        throw new Error(`국가교통정보센터가 ${timeoutMs / 1000}초 안에 응답하지 않았어요.`);
      }
      throw first.reason instanceof Error ? first.reason : new Error(String(first.reason));
    }
    return {
      cctvs: cctvsAlong(req.routes, ok.flatMap((r) => r.value)),
      partial: cells.length < all.length || ok.length < settled.length,
      fetchedAt: new Date(now()).toISOString(),
    };
  };
}
