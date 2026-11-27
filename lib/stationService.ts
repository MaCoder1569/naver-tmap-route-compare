/**
 * 경로 주변 주유소 (DESIGN 3.3, M7 재설계).
 * 두 경로를 함께 덮는 중심점마다 오피넷 반경 5km 조회 → ID 중복 제거 → 경로별로 가는 길(일반도로 150m·고속도로 휴게소 500m 안)만 남겨 경로상 위치 순 정렬.
 * 오피넷 하루 한도 때문에 중심점 수를 제한하고, 하루 호출 수를 세어 예산을 넘으면 부르지 않는다.
 */
import { CACHE_TTL_MS, HIGHWAY, PROVIDER_TIMEOUT_MS, STATION_DETOUR, STATION_SEARCH, OPINET_DOWN_MESSAGE } from "@/lib/config";
import { detourWindow, isOnTheWay, type DetourProbe } from "@/lib/detour";
import { TtlCache, type Clock } from "@/lib/cache";
import { coverCenters, pathLengthM, routeLocator, roundCoord, segmentPositions, segmentsAlongside, type RoutePosition } from "@/lib/geo";
import { flagSpans, normalizeOpinetAround, type OpinetStation } from "@/lib/normalize";
import { withTimeout } from "@/lib/routeService";
import { isRestAreaStation } from "@/lib/stationName";
import type { FuelType, GasStation, LngLat, PathSpan, Provider, RouteStations } from "@/lib/types";

export type OpinetProvider = (center: LngLat, fuel: FuelType, signal: AbortSignal) => Promise<unknown>;

export interface StationRequest {
  routes: { provider: Provider; path: LngLat[]; highways?: PathSpan[] }[];
  fuel: FuelType;
}

export interface StationsResponse {
  routes: RouteStations[];
  fuel: FuelType;
  /** 경로가 길어 일부 구간만 조회했는지 */
  partial: boolean;
  /** 조회 시각 (ISO) */
  fetchedAt: string;
}

/**
 * 오피넷 연결 실패. 오피넷은 키가 틀리거나 막혀도(하루 한도 초과 등) 오류 대신 빈 목록 {"RESULT":{"OIL":[]}} 을
 * 준다 (2026-11-26 잘못된 키로 직접 확인). 모든 조회 지점이 빈 목록이면 따로 평균가로 연결을 확인하고,
 * 그것도 안 될 때만 이 오류로 알린다 (짧은 경로에 LPG 주유소가 정말 없을 수도 있어서).
 */
export class OpinetEmptyError extends Error {
  constructor() {
    super(`${OPINET_DOWN_MESSAGE}: 주유소 정보를 받지 못했어요. 오늘 조회 한도를 넘었거나 오피넷에 문제가 있을 수 있어요.`);
    this.name = "OpinetEmptyError";
  }
}

export class DailyBudgetError extends Error {
  constructor() {
    super("오늘 주유소 조회 한도가 다 찼어요. 내일 다시 시도해 주세요.");
    this.name = "DailyBudgetError";
  }
}

/** 한국 날짜 기준 하루 호출 수 (서버 인스턴스 메모리. 서버리스에서는 인스턴스마다 따로 센다) */
export class DailyCounter {
  private day = "";
  private used = 0;
  constructor(
    private readonly limit: number,
    private readonly now: Clock = Date.now,
  ) {}
  private today(): string {
    return new Date(this.now() + 9 * 3_600_000).toISOString().slice(0, 10);
  }
  remaining(): number {
    if (this.today() !== this.day) {
      this.day = this.today();
      this.used = 0;
    }
    return this.limit - this.used;
  }
  take(n: number): void {
    this.remaining();
    this.used += n;
  }
  /** 예약했지만 쓰지 않은 만큼 돌려준다 (날짜가 바뀌었으면 이미 초기화됨) */
  refund(n: number): void {
    this.remaining();
    this.used = Math.max(0, this.used - n);
  }
}

/** 오피넷 호출(반경 검색·전국 평균가)이 함께 쓰는 하루 예산 */
export const opinetCounter = new DailyCounter(STATION_SEARCH.opinetDailyBudget);

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try {
        out[i] = { status: "fulfilled", value: await fn(items[i]) };
      } catch (reason) {
        out[i] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * 경로마다 고속도로 구간에, 다른 경로가 고속도로·자동차전용도로로 판정한 길을 같은 방향으로 지나는 구간을 더한다.
 * 네이버 응답은 자동차전용도로(성남이천로 등)를 알려 주지 않아, 같은 길을 지나는 TMAP 판정을 빌린다 (HIGHWAY.shareWithinM).
 */
export function shareHighways(routes: { path: LngLat[]; highways?: PathSpan[] }[]): PathSpan[][] {
  return routes.map((r, i) => {
    const seg: boolean[] = new Array(Math.max(0, r.path.length - 1)).fill(false);
    for (const h of r.highways ?? []) for (let k = Math.max(0, h.from); k < Math.min(h.to, seg.length); k++) seg[k] = true;
    routes.forEach((o, j) => {
      if (j === i || !o.highways?.length) return;
      segmentsAlongside(r.path, o.path, o.highways, HIGHWAY.shareWithinM).forEach((f, k) => {
        if (f) seg[k] = true;
      });
    });
    return r.path.length < 2 ? (r.highways ?? []) : flagSpans(r.path, seg);
  });
}

/** 고속도로에서 들를 수 있는 주유소 (휴게소·방향 표기·도로공사 알뜰) */
export function isHighwayStation(s: Pick<OpinetStation, "name" | "brand">): boolean {
  return isRestAreaStation(s.name, s.brand);
}

/**
 * 경로에서 "가는 길에" 들를 수 있는 주유소만 (2026-11-26 사용자: TMAP 처럼 반대쪽·근처일 뿐인 곳은 빼기).
 * - 경로 500m 안 (일반도로 구간은 150m 안: 길가 주유소만)
 * - 진행 방향 오른쪽 (우측통행이라 왼쪽은 차를 돌려야 한다). 경로 바로 위(sideToleranceM 안)는 방향을 따지지 않는다
 * - 고속도로 구간이면 같은 방향 휴게소 주유소만 (고속도로 옆 일반도로 주유소는 나가야 들를 수 있다)
 */
export function stationsAlong(path: LngLat[], stations: OpinetStation[], fuel: FuelType, highways: PathSpan[] = []): GasStation[] {
  return stationsAlongDetailed(path, stations, fuel, highways).map((c) => c.station);
}

export interface AlongCandidate {
  station: GasStation;
  /** 고속도로 구간의 같은 방향 휴게소 (길 확인을 묻지 않는다) */
  restArea: boolean;
}

export function stationsAlongDetailed(path: LngLat[], stations: OpinetStation[], fuel: FuelType, highways: PathSpan[] = []): AlongCandidate[] {
  const out: AlongCandidate[] = [];
  const onHighwayAt = (pos: RoutePosition) => highways.some((h) => pos.segmentIndex >= h.from && pos.segmentIndex < h.to);
  if (path.length < 2) return out;
  const locate = routeLocator(path, STATION_SEARCH.maxDistFromRouteM);
  for (const s of stations) {
    const nearest = locate([s.lng, s.lat]);
    if (!nearest) continue;
    const canStop = (pos: RoutePosition) => {
      if (pos.side === "left" && pos.distFromRouteM > STATION_SEARCH.sideToleranceM) return false;
      if (onHighwayAt(pos)) return isHighwayStation(s);
      return pos.distFromRouteM <= STATION_SEARCH.localMaxDistFromRouteM;
    };
    // 가장 가까운 선분에서 못 들르면, 같은 길을 반대로 지나는 다른 구간(경유지 왕복 등)에서 들를 수 있는지 본다
    const pos = canStop(nearest)
      ? nearest
      : segmentPositions([s.lng, s.lat], path).find(
          (p) =>
            p.distFromRouteM <= Math.min(STATION_SEARCH.maxDistFromRouteM, nearest.distFromRouteM + STATION_SEARCH.otherPassToleranceM) &&
            canStop(p),
        );
    if (!pos) continue;
    const { distFromRouteM, distAlongRouteM } = pos;
    out.push({
      station: {
        id: s.id,
        name: s.name,
        brand: s.brand,
        lng: s.lng,
        lat: s.lat,
        prices: Number.isFinite(s.price) ? { [fuel]: s.price } : {},
        distFromRouteM: Math.round(distFromRouteM),
        distAlongRouteM: Math.round(distAlongRouteM),
      },
      restArea: onHighwayAt(pos),
    });
  }
  return out.sort((a, b) => a.station.distAlongRouteM - b.station.distAlongRouteM);
}

/**
 * 길 확인 (STATION_DETOUR): 휴게소가 아닌 후보를 싼 순으로 maxChecksPerRoute 곳까지 공급사에 물어,
 * 주유소에 들렀다 가도 거의 더 가지 않는 곳만 남긴다. 확인 못 한 곳(한도 넘음·실패)은 뺀다.
 * 다만 모두 실패하면(공급사 장애) 확인 없이 거리·방향 판정 결과를 그대로 돌려준다 (장애 격리).
 */
export async function keepOnTheWay(
  provider: Provider,
  path: LngLat[],
  candidates: AlongCandidate[],
  fuel: FuelType,
  probe: DetourProbe,
  cache: TtlCache<number>,
  timeoutMs: number = PROVIDER_TIMEOUT_MS,
): Promise<GasStation[]> {
  const toCheck = candidates
    .filter((c) => !c.restArea)
    .sort((x, y) => (x.station.prices[fuel] ?? Infinity) - (y.station.prices[fuel] ?? Infinity))
    .slice(0, STATION_DETOUR.maxChecksPerRoute);
  if (toCheck.length === 0) return candidates.filter((c) => c.restArea).map((c) => c.station);
  const total = pathLengthM(path);
  const settled = await mapPool(toCheck, STATION_DETOUR.concurrency, (c) => {
    const w = detourWindow(path, c.station.distAlongRouteM, total);
    const via: LngLat = [c.station.lng, c.station.lat];
    const key = [provider, c.station.id, ...roundCoord(w.a, 4), ...roundCoord(w.b, 4)].join(":");
    return cache.getOrLoad(key, () => withTimeout((s) => probe(provider, w.a, via, w.b, s), timeoutMs)).then((viaM) => isOnTheWay(viaM, w.pathM));
  });
  if (settled.every((s) => s.status === "rejected")) return candidates.map((c) => c.station);
  const ok = new Set(toCheck.filter((_, i) => settled[i].status === "fulfilled" && (settled[i] as PromiseFulfilledResult<boolean>).value).map((c) => c.station.id));
  return candidates.filter((c) => c.restArea || ok.has(c.station.id)).map((c) => c.station);
}

export interface StationServiceOptions {
  cache?: TtlCache<OpinetStation[]>;
  counter?: DailyCounter;
  timeoutMs?: number;
  now?: Clock;
  /** 주유소를 경유지로 넣은 짧은 경로 길이를 묻는다 (없으면 확인하지 않음: 픽스처 모드·테스트) */
  detour?: DetourProbe;
  detourCache?: TtlCache<number>;
  /** 모든 조회 지점이 빈 목록일 때 오피넷이 살아 있는지 따로 확인. 없으면 빈 결과를 그대로 돌려준다 */
  isOpinetUp?: () => Promise<boolean>;
}

export function createStationService(provider: OpinetProvider, opts: StationServiceOptions = {}) {
  const now = opts.now ?? Date.now;
  const cache = opts.cache ?? new TtlCache<OpinetStation[]>(CACHE_TTL_MS.stations, now);
  const counter = opts.counter ?? opinetCounter;
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  const detourCache = opts.detourCache ?? new TtlCache<number>(STATION_DETOUR.cacheTtlMs, now);

  return async function findStations(req: StationRequest): Promise<StationsResponse> {
    const { centers, partial } = coverCenters(req.routes.map((r) => r.path));
    const keyOf = (c: LngLat) => `${req.fuel}:${roundCoord(c, STATION_SEARCH.cacheCoordDecimals).join(",")}`;
    // 캐시에 있거나 다른 요청이 이미 부르는 중인 중심점은 새 호출이 아니므로 예산에서 빼지 않는다
    const uncached = new Set(centers.map(keyOf).filter((k) => cache.get(k) === undefined && !cache.isPending(k)));
    if (uncached.size > counter.remaining()) throw new DailyBudgetError();
    // 부르기 전에 한꺼번에 예약해야 동시 요청이 함께 예산을 넘지 못한다
    counter.take(uncached.size);
    const reserved = new Set(uncached);

    let settled: PromiseSettledResult<OpinetStation[]>[];
    try {
      settled = await mapPool(centers, STATION_SEARCH.concurrency, (c) => {
        const key = keyOf(c);
        return cache.getOrLoad(key, async () => {
          // 실제로 부른 호출은 예약에서 쓴 것으로 (실패한 호출도 한도에서 빠지므로 쓴 것으로 본다)
          if (!reserved.delete(key)) {
            // 시작할 때는 캐시에 있었는데 기다리는 사이 만료된 중심점: 예약이 없으니 여기서 확인하고 센다
            if (counter.remaining() <= 0) throw new DailyBudgetError();
            counter.take(1);
          }
          return normalizeOpinetAround(await withTimeout((s) => provider(c, req.fuel, s), timeoutMs));
        });
      });
    } finally {
      // 그사이 다른 요청이 대신 불러 줘서 쓰지 않은 예약은 돌려준다
      counter.refund(reserved.size);
    }
    const ok = settled.filter((s): s is PromiseFulfilledResult<OpinetStation[]> => s.status === "fulfilled");
    if (ok.length === 0 && settled.length > 0) {
      const first = settled[0] as PromiseRejectedResult;
      throw first.reason instanceof Error ? first.reason : new Error(String(first.reason));
    }
    if (ok.every((r) => r.value.length === 0) && opts.isOpinetUp && !(await opts.isOpinetUp())) throw new OpinetEmptyError();
    const unique = new Map<string, OpinetStation>();
    for (const s of ok.flatMap((r) => r.value)) unique.set(s.id, s);

    const highways = shareHighways(req.routes);
    const routes = await Promise.all(
      req.routes.map(async (r, i) => {
        const candidates = stationsAlongDetailed(r.path, [...unique.values()], req.fuel, highways[i]);
        const stations = opts.detour ? await keepOnTheWay(r.provider, r.path, candidates, req.fuel, opts.detour, detourCache, timeoutMs) : candidates.map((c) => c.station);
        return { provider: r.provider, stations };
      }),
    );
    return {
      routes,
      fuel: req.fuel,
      partial: partial || ok.length < settled.length,
      fetchedAt: new Date(now()).toISOString(),
    };
  };
}
