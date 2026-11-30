/**
 * 주유소 보기 "주변" (2026-11-26 사용자 요청): 한 지점 반경 5km 안의 주유소를 가격이 낮은 순으로 몇 곳.
 * 오피넷 aroundAll 1회. 경로 주유소와 같은 하루 예산(opinetCounter)을 쓴다.
 */
import { distance, point } from "@turf/turf";
import { CACHE_TTL_MS, PROVIDER_TIMEOUT_MS, STATION_NEARBY, STATION_SEARCH } from "@/lib/shared/config";
import { TtlCache, type Clock } from "@/lib/server/cache";
import { roundCoord } from "@/lib/shared/geo";
import { normalizeOpinetAround, type OpinetStation } from "@/lib/server/normalize";
import { withTimeout } from "@/lib/route/routeService";
import { DailyBudgetError, OpinetEmptyError, opinetCounter, type DailyCounter, type OpinetProvider } from "@/lib/station/stationService";
import type { FuelType, LngLat } from "@/lib/shared/types";

export interface NearbyRequest {
  center: LngLat;
  fuel: FuelType;
}

export interface NearbyStation {
  id: string;
  name: string;
  brand: string;
  lng: number;
  lat: number;
  /** 원/L (가격 없는 곳은 빼고 보낸다) */
  price: number;
  /** 조회 지점에서 직선거리 (m) */
  distM: number;
}

export interface NearbyResponse {
  center: LngLat;
  fuel: FuelType;
  radiusM: number;
  /** 가격 낮은 순 (같으면 가까운 순), 최대 STATION_NEARBY.limit 곳 */
  stations: NearbyStation[];
  fetchedAt: string;
}

/** 반경 안·가격 있는 곳만, 싼 순(같으면 가까운 순)으로 limit 곳 */
export function cheapestNearby(center: LngLat, stations: OpinetStation[], radiusM = STATION_NEARBY.radiusM, limit = STATION_NEARBY.limit): NearbyStation[] {
  const unique = new Map<string, OpinetStation>();
  for (const s of stations) unique.set(s.id, s);
  return [...unique.values()]
    .filter((s) => Number.isFinite(s.price))
    .map((s) => ({
      id: s.id,
      name: s.name,
      brand: s.brand,
      lng: s.lng,
      lat: s.lat,
      price: s.price,
      distM: Math.round(distance(point(center), point([s.lng, s.lat]), { units: "meters" })),
    }))
    .filter((s) => s.distM <= radiusM)
    .sort((a, b) => a.price - b.price || a.distM - b.distM)
    .slice(0, limit);
}

export interface NearbyServiceOptions {
  cache?: TtlCache<OpinetStation[]>;
  counter?: DailyCounter;
  timeoutMs?: number;
  now?: Clock;
  isOpinetUp?: () => Promise<boolean>;
}

export function createNearbyService(provider: OpinetProvider, opts: NearbyServiceOptions = {}) {
  const now = opts.now ?? Date.now;
  const cache = opts.cache ?? new TtlCache<OpinetStation[]>(CACHE_TTL_MS.stations, now);
  const counter = opts.counter ?? opinetCounter;
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;

  return async function findNearby(req: NearbyRequest): Promise<NearbyResponse> {
    const key = `${req.fuel}:${roundCoord(req.center, STATION_SEARCH.cacheCoordDecimals).join(",")}`;
    const raw = await cache.getOrLoad(key, async () => {
      // 호출 직전에 예약 (실패한 호출도 한도에서 빠지므로 돌려주지 않는다)
      if (counter.remaining() <= 0) throw new DailyBudgetError();
      counter.take(1);
      return normalizeOpinetAround(await withTimeout((s) => provider(req.center, req.fuel, s), timeoutMs));
    });
    // 오피넷은 막혀도 빈 목록을 준다: 빈 결과면 연결부터 확인 (stationService 와 같은 방식)
    if (raw.length === 0 && opts.isOpinetUp && !(await opts.isOpinetUp())) throw new OpinetEmptyError();
    return {
      center: req.center,
      fuel: req.fuel,
      radiusM: STATION_NEARBY.radiusM,
      stations: cheapestNearby(req.center, raw),
      fetchedAt: new Date(now()).toISOString(),
    };
  };
}
