/** 길 확인: 주유소를 경유지로 넣은 짧은 경로가 원래 길보다 거의 더 가지 않을 때만 남긴다 (STATION_DETOUR) */
import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/cache";
import { STATION_DETOUR } from "@/lib/config";
import { detourWindow, isOnTheWay, type DetourProbe } from "@/lib/detour";
import { pathLengthM } from "@/lib/geo";
import { keepOnTheWay, type AlongCandidate } from "@/lib/stationService";
import type { LngLat } from "@/lib/types";

// 북쪽으로 약 4.4km 직선
const path: LngLat[] = [[126.9, 37.5], [126.9, 37.54]];
const total = pathLengthM(path);
const cand = (id: string, along: number, price: number, restArea = false): AlongCandidate => ({
  station: { id, name: id, brand: "S-OIL", lng: 126.9003, lat: 37.5 + along / 111_195, prices: { diesel: price }, distFromRouteM: 30, distAlongRouteM: along },
  restArea,
});

describe("detourWindow", () => {
  it("주유소 앞뒤 1km, 출발·도착에서는 잘린다", () => {
    const mid = detourWindow(path, 2_000, total);
    expect(mid.pathM).toBe(2_000);
    expect(mid.a[1]).toBeCloseTo(37.5 + 1_000 / 111_195, 3);
    const start = detourWindow(path, 300, total);
    expect(start.a).toEqual(path[0]);
    expect(start.pathM).toBe(1_300);
  });

  it("돌아가는 거리가 300m 넘으면 가는 길이 아니다", () => {
    expect(isOnTheWay(2_100, 2_000)).toBe(true);
    expect(isOnTheWay(2_000 + STATION_DETOUR.maxExtraM + 1, 2_000)).toBe(false);
  });
});

describe("keepOnTheWay", () => {
  // 주유소 이름으로 돌아가는 거리를 정하는 가짜 공급사: "길가" 는 +50m, "골목" 은 +900m (대방역 네오시티 같은 곳)
  const extra: Record<string, number> = { 길가: 50, 골목: 900 };
  const probeFor = (ids: Record<string, string>): DetourProbe =>
    vi.fn(async (_p, a, via, b) => {
      const s = Object.entries(ids).find(([, id]) => id === `${via[0]},${via[1]}`)?.[0] ?? "길가";
      return pathLengthM([a, b]) + extra[s];
    });

  it("들렀다 가도 거의 더 가지 않는 곳만, 휴게소는 묻지 않고 남긴다", async () => {
    const roadside = cand("길가", 1_500, 1_830);
    const alley = { ...cand("골목", 2_500, 1_800), station: { ...cand("골목", 2_500, 1_800).station, lng: 126.9013 } };
    const rest = cand("휴게소", 3_500, 1_820, true);
    const probe = probeFor({ 골목: `${alley.station.lng},${alley.station.lat}` });
    const kept = await keepOnTheWay("tmap", path, [roadside, alley, rest], "diesel", probe, new TtlCache<number>(60_000));
    expect(kept.map((s) => s.id)).toEqual(["길가", "휴게소"]);
    expect(probe).toHaveBeenCalledTimes(2);
  });

  it("같은 확인은 캐시에서", async () => {
    const cache = new TtlCache<number>(60_000);
    const probe = probeFor({});
    await keepOnTheWay("naver", path, [cand("길가", 1_500, 1_830)], "diesel", probe, cache);
    await keepOnTheWay("naver", path, [cand("길가", 1_500, 1_830)], "diesel", probe, cache);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it("한도를 넘으면 싼 순으로만 묻고 나머지는 뺀다", async () => {
    const many = Array.from({ length: STATION_DETOUR.maxChecksPerRoute + 3 }, (_, i) => cand(`s${i}`, 100 + i * 100, 2_000 - i));
    const kept = await keepOnTheWay("tmap", path, many, "diesel", probeFor({}), new TtlCache<number>(60_000));
    expect(kept).toHaveLength(STATION_DETOUR.maxChecksPerRoute);
    expect(kept.map((s) => s.id)).not.toContain("s0"); // 가장 비싼 곳
  });

  it("일부 실패는 빼고, 모두 실패하면(공급사 장애) 확인 없이 돌려준다", async () => {
    const a = cand("길가", 1_500, 1_830);
    const b = { ...cand("b", 2_500, 1_800), station: { ...cand("b", 2_500, 1_800).station, lng: 126.9004 } };
    const failB: DetourProbe = async (_p, aa, via, bb) => {
      if (via[0] === 126.9004) throw new Error("timeout");
      return pathLengthM([aa, bb]) + 10;
    };
    expect((await keepOnTheWay("tmap", path, [a, b], "diesel", failB, new TtlCache<number>(60_000))).map((s) => s.id)).toEqual(["길가"]);
    const down: DetourProbe = async () => {
      throw new Error("down");
    };
    expect((await keepOnTheWay("tmap", path, [a, b], "diesel", down, new TtlCache<number>(60_000))).map((s) => s.id)).toEqual(["길가", "b"]);
  });
});
