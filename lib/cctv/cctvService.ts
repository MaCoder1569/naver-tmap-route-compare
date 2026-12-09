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
  /** jams: 서행·정체 구간의 [시작, 끝] 꼭짓점 번호 (RouteResult.traffic 에서 smooth 아닌 것) */
  routes: { provider: Provider; path: LngLat[]; jams?: [number, number][] }[];
}

export interface CctvResponse {
  cctvs: Cctv[];
  /** 일부 칸을 못 불렀거나(실패·칸 수 제한) 해서 빠진 구간이 있을 수 있다 */
  partial: boolean;
  fetchedAt: string;
}

/** 조회 상자 하나와, 그 안에 막히는 구간(서행·정체)이 지나는지 */
export interface CoverBox {
  bbox: [LngLat, LngLat];
  /** 두 경로 중 한쪽이라도 이 상자 안에서 서행·정체 → 빼지 않고 부른다 */
  jam: boolean;
}

/**
 * 경로를 따라가며 덮는 조회 상자들 (2026-12-09).
 * ITS 는 상자가 크면 느려진다(1° 칸 10초 넘게 응답 없음, 0.1° 칸 1.5초). 넓이만 묶었더니 동서로 곧은 길에서
 * 가늘고 긴(1° 넘는) 상자가 나와 시간 초과 → 가로·세로 각각 maxSideDeg 안으로 묶는다.
 * 두 번째 경로는 이미 덮인 구간을 건너뛰되, 그 구간이 두 번째 경로에서 막히면 덮은 상자를 막힘으로 표시한다.
 * 상자는 판정 거리만큼 넓힌다.
 */
export function coverRouteBoxes(
  routes: { path: LngLat[]; jams?: [number, number][] }[],
  maxSideDeg: number = CCTV_SEARCH.boxMaxSideDeg,
  stepDeg: number = CCTV_SEARCH.boxStepDeg,
): CoverBox[] {
  const out: CoverBox[] = [];
  const marginOf = (lat: number) => (CCTV_SEARCH.maxDistFromRouteM * 1.5) / 111_000 / Math.cos((lat * Math.PI) / 180);
  // 넓히기 전 상자: 이 안의 점은 판정 거리(여유 포함)까지 덮여 있다. 넓힌 상자로 보면 가장자리 옆 경로의
  // 100m 안 CCTV 가 빠질 수 있다 (2026-12-09 Codex 리뷰). cores[i] 는 out[i] 의 넓히기 전 상자
  const cores: [number, number, number, number][] = [];
  const coreOf = ([lng, lat]: LngLat) => cores.findIndex(([a, b, c, d]) => lng >= a && lng <= c && lat >= b && lat <= d);
  for (const { path, jams = [] } of routes) {
    // 선분 i 가 막히는지 (TrafficSpan 의 from~to 는 꼭짓점 번호)
    const segJam = (i: number) => jams.some(([from, to]) => i >= from && i < to);
    // 긴 선분은 잘게 나눠 상자를 끊을 수 있게. 점마다 앞뒤 선분이 막히는지 함께 든다
    const pts: { p: LngLat; jam: boolean }[] = [];
    path.forEach((p, i) => {
      pts.push({ p, jam: segJam(i) || (i > 0 && segJam(i - 1)) });
      const q = path[i + 1];
      if (!q) return;
      const n = Math.ceil(Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) / stepDeg);
      const jam = segJam(i);
      for (let k = 1; k < n; k++) pts.push({ p: [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n], jam });
    });
    let box: [number, number, number, number] | null = null; // minLng, minLat, maxLng, maxLat
    let boxJam = false;
    let last: LngLat | null = null;
    const close = () => {
      if (!box) return;
      const m = marginOf((box[1] + box[3]) / 2);
      cores.push(box);
      out.push({
        bbox: [
          [box[0] - m, box[1] - m],
          [box[2] + m, box[3] + m],
        ],
        jam: boxJam,
      });
      box = null;
      boxJam = false;
    };
    for (const { p, jam } of pts) {
      const covered = coreOf(p);
      if (covered >= 0) {
        if (jam) out[covered].jam = true;
        // 이미 덮인 점: 열린 상자는 이 점까지 이어 닫는다 (틈이 없게)
        if (box) {
          box = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])];
          boxJam ||= jam;
          close();
        }
        last = p;
        continue;
      }
      if (!box) {
        // 앞 점(덮인 점이거나 이전 상자 끝)부터 시작해 틈이 없게
        const s = last ?? p;
        box = [Math.min(s[0], p[0]), Math.min(s[1], p[1]), Math.max(s[0], p[0]), Math.max(s[1], p[1])];
        boxJam = jam;
      } else {
        const next: [number, number, number, number] = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])];
        const m = 2 * marginOf((next[1] + next[3]) / 2);
        if (next[2] - next[0] + m > maxSideDeg || next[3] - next[1] + m > maxSideDeg) {
          close();
          box = [Math.min(last![0], p[0]), Math.min(last![1], p[1]), Math.max(last![0], p[0]), Math.max(last![1], p[1])];
          boxJam = jam;
        } else {
          box = next;
          boxJam ||= jam;
        }
      }
      last = p;
    }
    close();
  }
  return out;
}

/** 막힘 정보 없이 덮는 상자만 (테스트·단순 사용) */
export function coverBoxes(paths: LngLat[][], maxSideDeg?: number, stepDeg?: number): [LngLat, LngLat][] {
  return coverRouteBoxes(paths.map((path) => ({ path })), maxSideDeg, stepDeg).map((b) => b.bbox);
}

/**
 * 부를 상자 고르기 (2026-12-09 사용자): 막히는 상자는 전부, 안 막히는 상자는 경로 순서대로 sparseEvery 칸에 하나.
 * 그래도 maxBoxes 를 넘으면 막히는 상자를 먼저 두고 나머지를 고르게 뺀다.
 */
export function pickBoxes(
  all: CoverBox[],
  sparseEvery: number = CCTV_SEARCH.sparseEvery,
  max: number = CCTV_SEARCH.maxBoxes,
): { boxes: [LngLat, LngLat][]; cut: boolean } {
  let smooth = 0;
  const jam: [LngLat, LngLat][] = [];
  const rest: [LngLat, LngLat][] = [];
  for (const b of all) {
    if (b.jam) jam.push(b.bbox);
    else if (smooth++ % sparseEvery === 0) rest.push(b.bbox);
  }
  const cut = jam.length + rest.length > max;
  if (jam.length >= max) return { boxes: pickEvenly(jam, max), cut };
  return { boxes: [...jam, ...pickEvenly(rest, max - jam.length)], cut };
}

/** n 개 중 max 개를 고르게 고른다 */
function pickEvenly<T>(items: T[], max: number): T[] {
  if (items.length <= max) return items;
  return Array.from({ length: max }, (_, i) => items[Math.floor((i * items.length) / max)]);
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

/** 전체 시간 예산을 넘겨 부르지 않은 상자 */
class SkippedError extends Error {
  constructor() {
    super("시간 예산을 넘겨 부르지 않았어요.");
    this.name = "SkippedError";
  }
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

  /** 연결이 안 돼 ITS 를 잠시 부르지 않는 끝 시각 */
  let coolUntil = 0;

  return async function findCctvs(req: CctvRequest): Promise<CctvResponse> {
    if (now() < coolUntil) {
      throw new Error("국가교통정보센터 연결이 잠시 안 돼요. 몇 분 뒤 다시 눌러 주세요.");
    }
    const all = coverRouteBoxes(req.routes);
    // 안 막히는 구간을 띄엄띄엄 부르는 건 정한 방식이라 partial 로 보지 않는다 (한도로 잘렸거나 실패했을 때만)
    const { boxes, cut } = pickBoxes(all);
    const tasks = boxes.flatMap((box) => CCTV_SEARCH.roadTypes.map((roadType) => ({ box, roadType })));
    const startedAt = now();
    const stats = { ok: 0, timeout: 0, failed: 0, skipped: 0 };
    const settled = await mapPool(tasks, CCTV_SEARCH.concurrency, ({ box, roadType }) => {
      // 시간 예산을 넘었거나, 하나도 못 받은 채 여러 번 실패했으면(차단·장애) 더 부르지 않는다.
      // 한 건이라도 받았으면 ITS 는 닿는 것이라 느린 상자 몇 개 때문에 나머지를 버리지 않는다
      if (
        now() - startedAt > CCTV_SEARCH.startDeadlineMs ||
        (stats.ok === 0 && stats.timeout + stats.failed >= CCTV_SEARCH.maxFailuresPerSearch)
      ) {
        stats.skipped++;
        return Promise.reject(new SkippedError());
      }
      return cache
        // 같은 경로를 껐다 켜거나 다시 검색하면 같은 상자 → 서버 캐시
        .getOrLoad(`${roadType}:${box.flat().map((v) => v.toFixed(4)).join(",")}`, async () =>
          normalizeItsCctv(await withTimeout((s) => provider(box, roadType, s), timeoutMs)),
        )
        .then(
          (list) => {
            stats.ok++;
            return list.map((cctv) => ({ cctv, roadType }));
          },
          (e: unknown) => {
            if (e instanceof TimeoutError) stats.timeout++;
            else stats.failed++;
            throw e;
          },
        );
    });
    // 배포에서 느린 원인을 볼 수 있게 (키·주소 없이 숫자만)
    console.info(`[cctv] boxes=${boxes.length}/${all.length} calls=${tasks.length} ok=${stats.ok} timeout=${stats.timeout} failed=${stats.failed} skipped=${stats.skipped} ms=${now() - startedAt}`);
    const ok = settled.filter((s): s is PromiseFulfilledResult<{ cctv: ItsCctv; roadType: CctvRoadType }[]> => s.status === "fulfilled");
    if (ok.length === 0 && settled.length > 0) {
      coolUntil = now() + CCTV_SEARCH.cooldownMs;
      const first = settled[0] as PromiseRejectedResult;
      if (first.reason instanceof TimeoutError) {
        // 배포에서 원인을 좁힐 수 있게 건수를 함께 보인다
        throw new Error(
          `국가교통정보센터가 ${timeoutMs / 1000}초 안에 응답하지 않았어요. (${tasks.length}건 중 시간 초과 ${stats.timeout}, 실패 ${stats.failed}, 건너뜀 ${stats.skipped})`,
        );
      }
      throw first.reason instanceof Error ? first.reason : new Error(String(first.reason));
    }
    return {
      cctvs: cctvsAlong(req.routes, ok.flatMap((r) => r.value)),
      partial: cut || ok.length < settled.length,
      fetchedAt: new Date(now()).toISOString(),
    };
  };
}
