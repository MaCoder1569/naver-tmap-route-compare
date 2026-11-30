import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/server/cache";
import { STATION_NEARBY } from "@/lib/shared/config";
import { cheapestNearby, createNearbyService } from "@/lib/station/nearbyService";
import { normalizeOpinetAround, type OpinetStation } from "@/lib/server/normalize";
import { BadRequestError } from "@/lib/route/routeRequest";
import { parseNearbyRequest } from "@/lib/station/stationRequest";
import { DailyBudgetError, DailyCounter, OpinetEmptyError } from "@/lib/station/stationService";
import type { LngLat } from "@/lib/shared/types";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8"));
const around5k = read("opinet/around_seoul-station_B027_r10000.json");
const seoulStation: LngLat = [126.9707, 37.5547];

describe("cheapestNearby", () => {
  const stations = normalizeOpinetAround(around5k);

  it("반경 안 가격 있는 곳만 싼 순으로 10곳", () => {
    const top = cheapestNearby(seoulStation, stations);
    expect(top).toHaveLength(STATION_NEARBY.limit);
    const prices = top.map((s) => s.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    for (const s of top) expect(s.distM).toBeLessThanOrEqual(STATION_NEARBY.radiusM);
    expect(top[0].price).toBe(Math.min(...stations.filter((s) => Number.isFinite(s.price)).map((s) => s.price)));
  });

  it("같은 가격이면 가까운 곳 먼저, 가격 없는 곳·중복은 뺀다", () => {
    const at = (id: string, price: number, dLat: number): OpinetStation => ({
      id,
      name: id,
      brand: "S-OIL",
      lng: seoulStation[0],
      lat: seoulStation[1] + dLat,
      price,
    });
    const top = cheapestNearby(seoulStation, [at("far", 1700, 0.02), at("near", 1700, 0.001), at("noprice", NaN, 0), at("near", 1700, 0.001), at("out", 1500, 0.1)]);
    expect(top.map((s) => s.id)).toEqual(["near", "far"]);
  });
});

describe("createNearbyService", () => {
  it("오피넷 1회, 같은 지점·유종은 캐시", async () => {
    const provider = vi.fn(async () => around5k);
    const counter = new DailyCounter(10);
    const find = createNearbyService(provider, { cache: new TtlCache<OpinetStation[]>(600_000), counter });
    const res = await find({ center: seoulStation, fuel: "diesel" });
    await find({ center: seoulStation, fuel: "diesel" });
    expect(provider).toHaveBeenCalledTimes(1);
    expect(counter.remaining()).toBe(9);
    expect(res.stations.length).toBe(STATION_NEARBY.limit);
    expect(res.radiusM).toBe(5000);
  });

  it("하루 예산이 다 차면 부르지 않는다", async () => {
    const provider = vi.fn(async () => around5k);
    const find = createNearbyService(provider, { cache: new TtlCache<OpinetStation[]>(600_000), counter: new DailyCounter(0) });
    await expect(find({ center: seoulStation, fuel: "diesel" })).rejects.toBeInstanceOf(DailyBudgetError);
    expect(provider).not.toHaveBeenCalled();
  });

  it("빈 결과에 오피넷도 죽어 있으면 연결 실패", async () => {
    const find = createNearbyService(async () => ({ RESULT: { OIL: [] } }), {
      cache: new TtlCache<OpinetStation[]>(600_000),
      counter: new DailyCounter(10),
      isOpinetUp: async () => false,
    });
    await expect(find({ center: seoulStation, fuel: "lpg" })).rejects.toBeInstanceOf(OpinetEmptyError);
  });
});

describe("parseNearbyRequest", () => {
  it("좌표·유종 검증", () => {
    expect(parseNearbyRequest({ center: seoulStation, fuel: "diesel" })).toEqual({ center: seoulStation, fuel: "diesel" });
    expect(() => parseNearbyRequest({ center: [0, 0], fuel: "diesel" })).toThrow(BadRequestError);
    expect(() => parseNearbyRequest({ center: seoulStation, fuel: "water" })).toThrow(BadRequestError);
    expect(() => parseNearbyRequest({ center: "x", fuel: "diesel" })).toThrow(BadRequestError);
  });
});
