import { describe, expect, it } from "vitest";
import { DEFAULT_FUEL, FUEL_CHOICES, alongLabel, cheapestIds, mapStations, mergeStations, sortStations } from "@/lib/station/stationView";
import type { GasStation, RouteStations } from "@/lib/shared/types";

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

  it("TOP 보기는 경로별 최저가 몇 곳만, 목록에서 고른 곳은 추가로", () => {
    const items = mergeStations(routes);
    const top2 = cheapestIds(routes, "gasoline", 2);
    expect(mapStations(items, "top", top2).map((i) => i.station.id).sort()).toEqual(["b", "d", "e"]);
    expect(mapStations(items, "top", top2, "c").map((i) => i.station.id).sort()).toEqual(["b", "c", "d", "e"]);
  });

  it("전체 보기는 가는 길의 주유소 모두", () => {
    const items = mergeStations(routes);
    expect(mapStations(items, "all", cheapestIds(routes, "gasoline", 2))).toHaveLength(items.length);
  });

  it("유종은 경유가 맨 앞이고 기본값", () => {
    expect(FUEL_CHOICES[0]).toBe("diesel");
    expect(DEFAULT_FUEL).toBe("diesel");
  });

  it("출발 후 위치 문구", () => {
    expect(alongLabel(240)).toBe("출발 후 200m");
    expect(alongLabel(2_460)).toBe("출발 후 2.5km");
    expect(alongLabel(12_400)).toBe("출발 후 12km");
  });
});

describe("markerHtml", async () => {
  const { markerHtml } = await import("@/components/station/StationLayer");
  const item = mergeStations(routes).find((i) => i.station.id === "d")!;

  it("TMAP 처럼 [상표] 유종 한 글자 + 가격, 최저가는 굵은 노란 테두리만", () => {
    const html = markerHtml(item, "gasoline", true, false);
    expect(html).toContain(">S<"); // S-OIL 배지
    expect(html).toContain(">휘<");
    expect(html).toContain("1,650");
    expect(html).toContain("4px solid #facc15");
    expect(html).not.toContain("최저");
    expect(markerHtml(item, "gasoline", false, false)).not.toContain("#facc15");
    expect(markerHtml({ ...item, station: { ...item.station, prices: { diesel: 1500 } } }, "diesel", false, false)).toContain(">경<");
  });

  it("상호에 HTML 이 섞여도 이스케이프", () => {
    const bad = { ...item, station: { ...item.station, id: '"><img src=x>', brand: "<b>" } };
    const html = markerHtml(bad, "gasoline", false, false);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
  });
});
