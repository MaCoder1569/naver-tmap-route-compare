/** 네이버 NCP Maps Directions 5 클라이언트 (서버 전용). */
import "server-only";
import { ENDPOINTS, WAYPOINTS } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { readJson } from "@/lib/server/providers/http";
import type { LngLat } from "@/lib/shared/types";

/** option 코드 여러 개를 `:`로 묶어 한 번에 요청한다. 원본 JSON을 반환. */
export async function fetchNaverDirections(
  origin: LngLat,
  destination: LngLat,
  optionCodes: string[],
  signal?: AbortSignal,
  waypoints: LngLat[] = [],
): Promise<unknown> {
  const url = new URL(ENDPOINTS.naverDirections.url);
  url.searchParams.set("start", origin.join(","));
  url.searchParams.set("goal", destination.join(","));
  if (waypoints.length) url.searchParams.set("waypoints", waypoints.map((w) => w.join(",")).join(WAYPOINTS.naverSeparator));
  url.searchParams.set("option", optionCodes.join(":"));
  const res = await fetch(url, {
    headers: {
      "x-ncp-apigw-api-key-id": getServerEnv("NAVER_MAPS_KEY_ID"),
      "x-ncp-apigw-api-key": getServerEnv("NAVER_MAPS_KEY"),
    },
    signal,
    cache: "no-store",
  });
  return readJson(res, "네이버");
}
