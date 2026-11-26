/** 주유소 표시 로직 (화면과 분리해 테스트). */
import { STATION_MAP } from "@/lib/config";
import type { FuelType, GasStation, Provider, RouteStations } from "@/lib/types";

export const FUEL_LABEL: Record<FuelType, string> = { gasoline: "휘발유", diesel: "경유", lpg: "LPG", premium: "고급휘발유" };
/** 지도 말풍선용 한 글자 */
export const FUEL_SHORT: Record<FuelType, string> = { gasoline: "휘", diesel: "경", lpg: "L", premium: "고" };
/** 화면 토글에 보이는 유종 (DESIGN F5). 경유를 맨 앞·기본값으로 (2026-11-26 사용자 요청) */
export const FUEL_CHOICES: FuelType[] = ["diesel", "gasoline", "lpg"];
export const DEFAULT_FUEL: FuelType = FUEL_CHOICES[0];

/** 주유소 보기: all = 구간별 최저가(지도는 뭉친 곳마다 1곳, 목록은 전체), top = 경로별 최저가 몇 곳 */
export type StationViewMode = "all" | "top";

/** 지도에 그릴 주유소 1곳: 여러 경로에 걸친 주유소는 한 번만 */
export interface StationItem {
  station: GasStation;
  providers: Provider[];
  /** 경로별 출발지 기준 위치 (m) */
  along: Partial<Record<Provider, number>>;
}

export function mergeStations(routes: RouteStations[]): StationItem[] {
  const byId = new Map<string, StationItem>();
  for (const r of routes) {
    for (const s of r.stations) {
      const item = byId.get(s.id) ?? { station: s, providers: [], along: {} };
      item.providers.push(r.provider);
      item.along[r.provider] = s.distAlongRouteM;
      byId.set(s.id, item);
    }
  }
  return [...byId.values()];
}

export function priceOf(s: GasStation, fuel: FuelType): number | undefined {
  const p = s.prices[fuel];
  return typeof p === "number" && Number.isFinite(p) ? p : undefined;
}

/** 경로별 가격이 낮은 순 n곳의 ID */
export function cheapestIds(routes: RouteStations[], fuel: FuelType, n = 1): Partial<Record<Provider, string[]>> {
  const out: Partial<Record<Provider, string[]>> = {};
  for (const r of routes) {
    out[r.provider] = r.stations
      .filter((s) => priceOf(s, fuel) !== undefined)
      .sort((a, b) => priceOf(a, fuel)! - priceOf(b, fuel)! || a.distAlongRouteM - b.distAlongRouteM)
      .slice(0, n)
      .map((s) => s.id);
  }
  return out;
}

export type StationSort = "price" | "distance";

export function sortStations(stations: GasStation[], sort: StationSort, fuel: FuelType): GasStation[] {
  const copy = [...stations];
  if (sort === "distance") return copy.sort((a, b) => a.distAlongRouteM - b.distAlongRouteM);
  return copy.sort((a, b) => (priceOf(a, fuel) ?? Infinity) - (priceOf(b, fuel) ?? Infinity) || a.distAlongRouteM - b.distAlongRouteM);
}

/** 경로 길이 → 뭉침 판단 거리 (m) */
export function clusterRadiusM(routeLengthM: number): number {
  const { clusterRouteRatio, clusterMinM, clusterMaxM } = STATION_MAP;
  return Math.min(clusterMaxM, Math.max(clusterMinM, routeLengthM * clusterRouteRatio));
}

function distM(a: GasStation, b: GasStation): number {
  // 짧은 거리라 평면 근사로 충분하다
  const kx = 111_320 * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot((a.lng - b.lng) * kx, (a.lat - b.lat) * 110_540);
}

/**
 * 뭉친 주유소는 가장 싼 1곳만: 싼 순서로 보면서 이미 고른 곳과 radiusM 안이면 뺀다.
 * 가격이 없는 주유소는 지도에 올리지 않는다.
 */
export function cheapestPerCluster(items: StationItem[], fuel: FuelType, radiusM: number): StationItem[] {
  const priced = items
    .filter((i) => priceOf(i.station, fuel) !== undefined)
    .sort((a, b) => priceOf(a.station, fuel)! - priceOf(b.station, fuel)! || a.station.id.localeCompare(b.station.id));
  const kept: StationItem[] = [];
  for (const i of priced) if (!kept.some((k) => distM(k.station, i.station) < radiusM)) kept.push(i);
  return kept;
}

/**
 * 지도에 올릴 주유소. 구간별 보기는 뭉친 곳마다 최저가 1곳(clusterM), TOP 보기는 경로별 가격이 낮은 순 몇 곳(topIds).
 * 두 경로에 같은 주유소는 mergeStations 에서 이미 하나다. 목록에서 고른 주유소는 함께 보여준다.
 */
export function mapStations(
  items: StationItem[],
  mode: StationViewMode,
  topIds: Partial<Record<Provider, string[]>>,
  selectedId: string | null = null,
  cluster: { fuel: FuelType; radiusM: number } | null = null,
): StationItem[] {
  const keep = new Set(
    mode === "all"
      ? (cluster ? cheapestPerCluster(items, cluster.fuel, cluster.radiusM) : items).map((i) => i.station.id)
      : Object.values(topIds).flat(),
  );
  if (selectedId) keep.add(selectedId);
  return items.filter((i) => keep.has(i.station.id));
}

export const TOP_N = STATION_MAP.topPerRoute;

/** 출발 후 위치 문구 */
export function alongLabel(m: number): string {
  return m < 1000 ? `출발 후 ${Math.round(m / 100) * 100}m` : `출발 후 ${(m / 1000).toFixed(m < 10_000 ? 1 : 0)}km`;
}
