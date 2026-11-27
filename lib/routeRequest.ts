/** /api/routes 요청 본문 검증 */
import { WAYPOINTS } from "@/lib/config";
import { isRouteOptionId, type RouteOptionId } from "@/lib/routeOptions";
import type { RouteRequest } from "@/lib/routeService";
import type { LngLat, Provider } from "@/lib/types";

/** 대한민국 대략 범위 (WGS84) */
export const BOUNDS = { minLng: 124, maxLng: 132, minLat: 33, maxLat: 39 };

export class BadRequestError extends Error {}

function parsePoint(v: unknown, field: string): LngLat {
  const p = v as { lng?: unknown; lat?: unknown } | null;
  const lng = p?.lng;
  const lat = p?.lat;
  if (typeof lng !== "number" || typeof lat !== "number" || !Number.isFinite(lng) || !Number.isFinite(lat)) {
    throw new BadRequestError(`${field} 는 { lng, lat } 숫자여야 합니다.`);
  }
  if (lng < BOUNDS.minLng || lng > BOUNDS.maxLng || lat < BOUNDS.minLat || lat > BOUNDS.maxLat) {
    throw new BadRequestError(`${field} 가 국내 좌표 범위를 벗어났습니다.`);
  }
  return [lng, lat];
}

export function parseRouteRequest(body: unknown): RouteRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("요청 본문이 JSON 객체가 아닙니다.");
  const b = body as Record<string, unknown>;
  const req: RouteRequest = {
    origin: parsePoint(b.origin, "origin"),
    destination: parsePoint(b.destination, "destination"),
  };
  if (b.waypoints !== undefined) {
    if (!Array.isArray(b.waypoints)) throw new BadRequestError("waypoints 는 배열이어야 합니다.");
    if (b.waypoints.length > WAYPOINTS.max) throw new BadRequestError(`경유지는 최대 ${WAYPOINTS.max}개입니다.`);
    const waypoints = b.waypoints.map((w, i) => parsePoint(w, `waypoints[${i}]`));
    if (waypoints.length) req.waypoints = waypoints;
  }
  if (b.options !== undefined) {
    if (!Array.isArray(b.options) || !b.options.every(isRouteOptionId)) {
      throw new BadRequestError("options 는 경로 옵션 id 배열이어야 합니다.");
    }
    req.options = b.options as RouteOptionId[];
  }
  if (b.providers !== undefined) {
    if (!Array.isArray(b.providers) || !b.providers.every((p) => p === "naver" || p === "tmap")) {
      throw new BadRequestError("providers 는 naver·tmap 배열이어야 합니다.");
    }
    if (b.providers.length) req.providers = [...new Set(b.providers as Provider[])];
  }
  return req;
}
