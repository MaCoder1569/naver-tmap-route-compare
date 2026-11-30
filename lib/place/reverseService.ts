/** 현재 위치 → 장소 이름 서비스: 좌표 반올림 캐시, 타임아웃. */
import { TtlCache } from "@/lib/server/cache";
import { PROVIDER_TIMEOUT_MS, REVERSE_GEOCODE } from "@/lib/shared/config";
import { normalizeReverseGeocode, type ReverseGeocodeResult } from "@/lib/server/normalize";
import { BOUNDS, BadRequestError } from "@/lib/route/routeRequest";
import { withTimeout } from "@/lib/route/routeService";

export type ReverseProvider = (lng: number, lat: number, signal: AbortSignal) => Promise<unknown | null>;

/** 쿼리 문자열의 lng·lat 검증 (국내 범위) */
export function parseReverseQuery(params: URLSearchParams): { lng: number; lat: number } {
  const lng = Number(params.get("lng"));
  const lat = Number(params.get("lat"));
  if (!params.get("lng") || !params.get("lat") || !Number.isFinite(lng) || !Number.isFinite(lat)) {
    throw new BadRequestError("lng, lat 는 숫자여야 합니다.");
  }
  if (lng < BOUNDS.minLng || lng > BOUNDS.maxLng || lat < BOUNDS.minLat || lat > BOUNDS.maxLat) {
    throw new BadRequestError("좌표가 국내 범위를 벗어났습니다.");
  }
  return { lng, lat };
}

export function createReverseService(
  provider: ReverseProvider,
  opts: { timeoutMs?: number; cache?: TtlCache<ReverseGeocodeResult | null> } = {},
) {
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  const cache = opts.cache ?? new TtlCache<ReverseGeocodeResult | null>(REVERSE_GEOCODE.cacheTtlMs);
  return async function reverseGeocode(lng: number, lat: number): Promise<ReverseGeocodeResult | null> {
    const d = REVERSE_GEOCODE.cacheDecimals;
    const key = `${lng.toFixed(d)},${lat.toFixed(d)}`;
    return cache.getOrLoad(key, async () => normalizeReverseGeocode(await withTimeout((s) => provider(lng, lat, s), timeoutMs)));
  };
}
