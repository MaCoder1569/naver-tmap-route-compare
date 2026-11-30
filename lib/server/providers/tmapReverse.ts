/** TMAP 리버스 지오코딩 클라이언트 (서버 전용). */
import "server-only";
import { ENDPOINTS, REVERSE_GEOCODE } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { readJson } from "@/lib/server/providers/http";

export async function fetchTmapReverseGeocode(lng: number, lat: number, signal?: AbortSignal): Promise<unknown | null> {
  const url = new URL(ENDPOINTS.tmapReverseGeocode.url);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("coordType", "WGS84GEO");
  url.searchParams.set("addressType", REVERSE_GEOCODE.addressType);
  const res = await fetch(url, {
    headers: { appKey: getServerEnv("TMAP_APP_KEY"), Accept: "application/json" },
    signal,
    cache: "no-store",
  });
  // POI 검색처럼 결과가 없으면 빈 본문일 수 있다
  if (res.status === 204) return null;
  return readJson(res, "TMAP");
}
