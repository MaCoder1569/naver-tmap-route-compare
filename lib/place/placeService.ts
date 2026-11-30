/** 장소 검색 서비스: 검색어 정리, 60초 캐시, 타임아웃. */
import { CACHE_TTL_MS, PLACE_SEARCH, PROVIDER_TIMEOUT_MS } from "@/lib/shared/config";
import { TtlCache } from "@/lib/server/cache";
import { normalizePois } from "@/lib/server/normalize";
import { withTimeout } from "@/lib/route/routeService";
import type { Place } from "@/lib/shared/types";

export type PoiProvider = (query: string, signal: AbortSignal) => Promise<unknown | null>;

/** 공백 정리 후 길이 제한. 너무 짧으면 null (호출하지 않음) */
export function cleanQuery(q: string | null | undefined): string | null {
  const t = (q ?? "").replace(/\s+/g, " ").trim().slice(0, PLACE_SEARCH.maxQueryLength);
  return t.length >= PLACE_SEARCH.minQueryLength ? t : null;
}

export function createPlaceService(
  provider: PoiProvider,
  opts: { timeoutMs?: number; cache?: TtlCache<Place[]> } = {},
) {
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  const cache = opts.cache ?? new TtlCache<Place[]>(CACHE_TTL_MS.routes);
  return async function searchPlaces(q: string | null | undefined): Promise<Place[]> {
    const query = cleanQuery(q);
    if (!query) return [];
    return cache.getOrLoad(query, async () => normalizePois(await withTimeout((s) => provider(query, s), timeoutMs)));
  };
}
