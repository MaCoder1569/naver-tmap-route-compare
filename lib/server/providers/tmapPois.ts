/** TMAP POI 통합 검색 클라이언트 (서버 전용). */
import "server-only";
import { ENDPOINTS, PLACE_SEARCH } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { readJson } from "@/lib/server/providers/http";

/**
 * 원본 JSON을 반환한다. 결과가 없으면 TMAP은 204(빈 본문)를 돌려주므로 null.
 * (2026-11-25 실제 호출로 확인)
 */
export async function fetchTmapPois(query: string, signal?: AbortSignal): Promise<unknown | null> {
  const url = new URL(ENDPOINTS.tmapPois.url);
  url.searchParams.set("searchKeyword", query);
  url.searchParams.set("count", String(PLACE_SEARCH.count));
  url.searchParams.set("reqCoordType", "WGS84GEO");
  url.searchParams.set("resCoordType", "WGS84GEO");
  const res = await fetch(url, {
    headers: { appKey: getServerEnv("TMAP_APP_KEY"), Accept: "application/json" },
    signal,
    cache: "no-store",
  });
  if (res.status === 204) return null;
  return readJson(res, "TMAP");
}
