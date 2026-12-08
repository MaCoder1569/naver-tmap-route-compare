/** 국가교통정보센터(ITS) CCTV 클라이언트 (서버 전용). 파라미터는 CCTV_SEARCH 의 검증 전 가정을 따른다. */
import "server-only";
import { CCTV_SEARCH, ENDPOINTS } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { readJson } from "@/lib/server/providers/http";
import type { LngLat } from "@/lib/shared/types";

export type ItsRoadType = (typeof CCTV_SEARCH.roadTypes)[number];

/** 경계 상자 안의 CCTV 목록 (원본 응답) */
export async function fetchItsCctv(
  [[minLng, minLat], [maxLng, maxLat]]: [LngLat, LngLat],
  roadType: ItsRoadType,
  signal?: AbortSignal,
): Promise<unknown> {
  const params = new URLSearchParams({
    apiKey: getServerEnv("ITS_API_KEY"),
    type: roadType,
    cctvType: CCTV_SEARCH.cctvType,
    minX: minLng.toFixed(4),
    maxX: maxLng.toFixed(4),
    minY: minLat.toFixed(4),
    maxY: maxLat.toFixed(4),
    getType: "json",
  });
  const res = await fetch(`${ENDPOINTS.itsCctv.url}?${params}`, { signal, cache: "no-store" });
  return readJson(res, "국가교통정보센터");
}
