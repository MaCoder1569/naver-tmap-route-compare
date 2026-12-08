/**
 * 경로 CCTV (서버 쪽): 화면의 경로(1~2개)를 덮는 격자 칸마다 ITS cctvInfo 를 고속도로·국도로 불러
 * 경로 가까이(CCTV_SEARCH.maxDistFromRouteM) 있는 것만 출발지부터 순서대로 돌려준다.
 */
import { CCTV_SEARCH, PROVIDER_TIMEOUT_MS } from "@/lib/shared/config";
import { TtlCache, type Clock } from "@/lib/server/cache";
import { normalizeItsCctv, type ItsCctv } from "@/lib/server/normalize";
import { withTimeout } from "@/lib/route/routeService";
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

/** 경로들이 지나는 격자 칸 [cx, cy] (중복 없이, 경로 순서대로). 긴 선분은 칸 크기 절반 간격으로 나눠 본다 */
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
  for (const path of paths) {
    path.forEach((p, i) => {
      add(p);
      const next = path[i + 1];
      if (!next) return;
      const steps = Math.ceil(Math.max(Math.abs(next[0] - p[0]), Math.abs(next[1] - p[1])) / (cellDeg / 2));
      for (let k = 1; k < steps; k++) add([p[0] + ((next[0] - p[0]) * k) / steps, p[1] + ((next[1] - p[1]) * k) / steps]);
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
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;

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
      throw first.reason instanceof Error ? first.reason : new Error(String(first.reason));
    }
    return {
      cctvs: cctvsAlong(req.routes, ok.flatMap((r) => r.value)),
      partial: cells.length < all.length || ok.length < settled.length,
      fetchedAt: new Date(now()).toISOString(),
    };
  };
}
