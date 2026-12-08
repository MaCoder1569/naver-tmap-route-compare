/** /api/stations 요청 본문 검증 */
import { OPINET_FUEL_CODES } from "@/lib/shared/config";
import { BOUNDS, BadRequestError } from "@/lib/route/routeRequest";
import type { NearbyRequest } from "@/lib/station/nearbyService";
import type { StationRequest } from "@/lib/station/stationService";
import type { FuelType, LngLat, PathSpan, Provider } from "@/lib/shared/types";

const MAX_ROUTES = 2;
const MAX_POINTS = 20_000;

export function parsePath(v: unknown): LngLat[] {
  if (!Array.isArray(v) || v.length < 2 || v.length > MAX_POINTS) {
    throw new BadRequestError(`path 는 좌표 2~${MAX_POINTS}개 배열이어야 합니다.`);
  }
  return v.map((p) => {
    if (!Array.isArray(p) || p.length !== 2) throw new BadRequestError("path 좌표는 [lng, lat] 이어야 합니다.");
    const [lng, lat] = p;
    if (typeof lng !== "number" || typeof lat !== "number" || !Number.isFinite(lng) || !Number.isFinite(lat)) {
      throw new BadRequestError("path 좌표는 숫자여야 합니다.");
    }
    if (lng < BOUNDS.minLng || lng > BOUNDS.maxLng || lat < BOUNDS.minLat || lat > BOUNDS.maxLat) {
      throw new BadRequestError("path 가 국내 좌표 범위를 벗어났습니다.");
    }
    return [lng, lat] as LngLat;
  });
}

function parseSpans(v: unknown, points: number): PathSpan[] | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > points) throw new BadRequestError("highways 는 구간 배열이어야 합니다.");
  return v.map((h) => {
    const { from, to } = (h ?? {}) as { from?: unknown; to?: unknown };
    if (!Number.isInteger(from) || !Number.isInteger(to) || (from as number) < 0 || (to as number) <= (from as number) || (to as number) >= points) {
      throw new BadRequestError("highways 구간은 path 인덱스 from < to 여야 합니다.");
    }
    return { from: from as number, to: to as number };
  });
}

export function parseStationRequest(body: unknown): StationRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("요청 본문이 JSON 객체가 아닙니다.");
  const b = body as Record<string, unknown>;
  if (typeof b.fuel !== "string" || !(b.fuel in OPINET_FUEL_CODES)) {
    throw new BadRequestError(`fuel 은 ${Object.keys(OPINET_FUEL_CODES).join(", ")} 중 하나여야 합니다.`);
  }
  if (!Array.isArray(b.routes) || b.routes.length < 1 || b.routes.length > MAX_ROUTES) {
    throw new BadRequestError(`routes 는 1~${MAX_ROUTES}개여야 합니다.`);
  }
  const seen = new Set<Provider>();
  const routes = b.routes.map((r: unknown): StationRequest["routes"][number] => {
    const provider = (r as { provider?: unknown })?.provider;
    if (provider !== "naver" && provider !== "tmap") throw new BadRequestError("provider 는 naver 또는 tmap 이어야 합니다.");
    if (seen.has(provider)) throw new BadRequestError("같은 provider 가 두 번 들어 있습니다.");
    seen.add(provider);
    const path = parsePath((r as { path?: unknown }).path);
    const highways = parseSpans((r as { highways?: unknown }).highways, path.length);
    return { provider, path, ...(highways ? { highways } : {}) };
  });
  return { routes, fuel: b.fuel as FuelType };
}

/** /api/stations/nearby 요청 본문 검증: { center: [lng, lat], fuel } */
export function parseNearbyRequest(body: unknown): NearbyRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("요청 본문이 JSON 객체가 아닙니다.");
  const b = body as Record<string, unknown>;
  if (typeof b.fuel !== "string" || !(b.fuel in OPINET_FUEL_CODES)) {
    throw new BadRequestError(`fuel 은 ${Object.keys(OPINET_FUEL_CODES).join(", ")} 중 하나여야 합니다.`);
  }
  const c = b.center;
  if (!Array.isArray(c) || c.length !== 2 || !c.every((n) => typeof n === "number" && Number.isFinite(n))) {
    throw new BadRequestError("center 는 [lng, lat] 숫자여야 합니다.");
  }
  const [lng, lat] = c as [number, number];
  if (lng < BOUNDS.minLng || lng > BOUNDS.maxLng || lat < BOUNDS.minLat || lat > BOUNDS.maxLat) {
    throw new BadRequestError("center 가 국내 좌표 범위를 벗어났습니다.");
  }
  return { center: [lng, lat], fuel: b.fuel as FuelType };
}
