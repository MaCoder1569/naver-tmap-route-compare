/** TMAP 자동차 경로안내 클라이언트 (서버 전용). */
import "server-only";
import { ENDPOINTS, TRAFFIC, WAYPOINTS } from "@/lib/shared/config";
import { getServerEnv } from "@/lib/server/env";
import { readJson } from "@/lib/server/providers/http";
import type { LngLat } from "@/lib/shared/types";

export async function fetchTmapRoute(
  origin: LngLat,
  destination: LngLat,
  searchOption: string,
  signal?: AbortSignal,
  waypoints: LngLat[] = [],
): Promise<unknown> {
  const res = await fetch(ENDPOINTS.tmapRoutes.url, {
    method: "POST",
    headers: {
      appKey: getServerEnv("TMAP_APP_KEY"),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      startX: String(origin[0]),
      startY: String(origin[1]),
      endX: String(destination[0]),
      endY: String(destination[1]),
      reqCoordType: "WGS84GEO",
      resCoordType: "WGS84GEO",
      searchOption,
      ...(waypoints.length ? { passList: waypoints.map((w) => w.join(",")).join(WAYPOINTS.tmapSeparator) } : {}),
      startName: "출발",
      endName: "도착",
      ...TRAFFIC.tmapRequestParam,
    }),
    signal,
    cache: "no-store",
  });
  return readJson(res, "TMAP");
}
