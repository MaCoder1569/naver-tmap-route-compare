/** 주유소 표시 로직 (화면과 분리해 테스트). */
import type { FuelType, GasStation, Provider, RouteStations } from "@/lib/types";

export const FUEL_LABEL: Record<FuelType, string> = { gasoline: "휘발유", diesel: "경유", lpg: "LPG", premium: "고급휘발유" };
/** 화면 토글에 보이는 유종 (DESIGN F5) */
export const FUEL_CHOICES: FuelType[] = ["gasoline", "diesel", "lpg"];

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

/** 이 줌보다 낮으면 경로별 최저가 3곳만 보여준다 (DESIGN 3.2) */
export const LOW_ZOOM = 12;

export function visibleAtZoom(items: StationItem[], zoom: number, cheapest3: Partial<Record<Provider, string[]>>): StationItem[] {
  if (zoom >= LOW_ZOOM) return items;
  const keep = new Set(Object.values(cheapest3).flat());
  return items.filter((i) => keep.has(i.station.id));
}

/** 출발 후 위치 문구 */
export function alongLabel(m: number): string {
  return m < 1000 ? `출발 후 ${Math.round(m / 100) * 100}m` : `출발 후 ${(m / 1000).toFixed(m < 10_000 ? 1 : 0)}km`;
}
