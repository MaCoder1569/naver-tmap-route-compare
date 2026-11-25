import { describe, expect, it } from "vitest";
import { alongLabel, cheapestIds, mergeStations, sortStations, visibleAtZoom } from "@/lib/stationView";
import type { GasStation, RouteStations } from "@/lib/types";

const st = (id: string, price: number | undefined, along: number): GasStation => ({
  id, name: id, brand: "S-OIL", lng: 127, lat: 37.5, prices: price === undefined ? {} : { gasoline: price }, distFromRouteM: 10, distAlongRouteM: along,
});

const routes: RouteStations[] = [
  { provider: "naver", stations: [st("a", 1800, 100), st("b", 1700, 2000), st("c", undefined, 3000), st("d", 1650, 5000)] },
  { provider: "tmap", stations: [st("b", 1700, 2500), st("e", 1900, 300)] },
];

describe("stationView", () => {
  it("두 경로가 공유하는 주유소는 한 번만, 경로별 위치를 모두 담는다", () => {
    const items = mergeStations(routes);
    expect(items.map((i) => i.station.id).sort()).toEqual(["a", "b", "c", "d", "e"]);
    const b = items.find((i) => i.station.id === "b")!;
    expect(b.providers).toEqual(["naver", "tmap"]);
    expect(b.along).toEqual({ naver: 2000, tmap: 2500 });
  });

  it("경로별 최저가 (가격 없는 곳 제외)", () => {
    expect(cheapestIds(routes, "gasoline")).toEqual({ naver: ["d"], tmap: ["b"] });
    expect(cheapestIds(routes, "gasoline", 3).naver).toEqual(["d", "b", "a"]);
    expect(cheapestIds(routes, "diesel")).toEqual({ naver: [], tmap: [] });
  });

  it("가격순은 가격 없는 곳을 맨 뒤로, 가까운 순은 경로상 위치", () => {
    expect(sortStations(routes[0].stations, "price", "gasoline").map((s) => s.id)).toEqual(["d", "b", "a", "c"]);
    expect(sortStations(routes[0].stations, "distance", "gasoline").map((s) => s.id)).toEqual(["a", "b", "c", "d"]);
  });

  it("낮은 줌에서는 경로별 최저가 3곳만", () => {
    const items = mergeStations(routes);
    const top3 = cheapestIds(routes, "gasoline", 3);
    expect(visibleAtZoom(items, 14, top3)).toHaveLength(5);
    expect(visibleAtZoom(items, 10, top3).map((i) => i.station.id).sort()).toEqual(["a", "b", "d", "e"]);
  });

  it("출발 후 위치 문구", () => {
    expect(alongLabel(240)).toBe("출발 후 200m");
    expect(alongLabel(2_460)).toBe("출발 후 2.5km");
    expect(alongLabel(12_400)).toBe("출발 후 12km");
  });
});
