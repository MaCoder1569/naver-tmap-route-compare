import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/server/cache";
import { STATION_SEARCH } from "@/lib/shared/config";
import { positionOnRoute } from "@/lib/shared/geo";
import { ProviderResponseError, normalizeNaver, normalizeOpinetAround, normalizeTmap, type OpinetStation } from "@/lib/server/normalize";
import { BadRequestError } from "@/lib/route/routeRequest";
import { parseStationRequest } from "@/lib/station/stationRequest";
import { DailyBudgetError, DailyCounter, OpinetEmptyError, createStationService, stationsAlong, type OpinetProvider } from "@/lib/station/stationService";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8"));
const around5k = read("opinet/around_seoul-station_B027_r10000.json");
const naverPath = normalizeNaver(read("naver/seoul-gangnam_default3.json")).find((r) => r.option === "recommend")!.path;
const tmapPath = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend").path;

describe("normalizeOpinetAround", () => {
  const stations = normalizeOpinetAround(around5k);

  it("KATEC 좌표를 WGS84 로, 상표 코드를 이름으로", () => {
    expect(stations).toHaveLength(47);
    const s = stations[0];
    expect(s.id).toBe("A0000134");
    expect(s.brand).toBe("S-OIL");
    expect(s.price).toBe(1832);
    expect(s.lng).toBeGreaterThan(126.9);
    expect(s.lng).toBeLessThan(127.1);
    expect(s.lat).toBeGreaterThan(37.5);
    expect(s.lat).toBeLessThan(37.6);
  });

  it("형식이 다르면 에러", () => {
    expect(() => normalizeOpinetAround({})).toThrow(ProviderResponseError);
  });
});

describe("stationsAlong", () => {
  const stations = normalizeOpinetAround(around5k);

  it("경로에서 멀리 있는 주유소는 빼고 경로상 위치 순으로 정렬", () => {
    const along = stationsAlong(naverPath, stations, "gasoline");
    expect(along.length).toBeGreaterThan(0);
    expect(along.length).toBeLessThan(stations.length);
    for (const s of along) expect(positionOnRoute([s.lng, s.lat], naverPath).distFromRouteM).toBeLessThanOrEqual(STATION_SEARCH.localMaxDistFromRouteM);
    const dists = along.map((s) => s.distAlongRouteM);
    expect(dists).toEqual([...dists].sort((a, b) => a - b));
    expect(along[0].prices.gasoline).toBeGreaterThan(1000);
  });
});

describe("createStationService", () => {
  const req = { routes: [{ provider: "naver" as const, path: naverPath }, { provider: "tmap" as const, path: tmapPath }], fuel: "gasoline" as const };

  it("두 경로가 중심점을 함께 쓰고, 중복 주유소는 한 번만", async () => {
    const provider = vi.fn(async () => around5k);
    const find = createStationService(provider, { cache: new TtlCache<OpinetStation[]>(600_000) });
    const res = await find(req);
    expect(provider.mock.calls.length).toBeLessThanOrEqual(4);
    expect(res.routes.map((r) => r.provider)).toEqual(["naver", "tmap"]);
    for (const r of res.routes) expect(new Set(r.stations.map((s) => s.id)).size).toBe(r.stations.length);
    expect(res.partial).toBe(false);
  });

  it("캐시에 있으면 다시 부르지 않는다", async () => {
    const provider = vi.fn(async () => around5k);
    const find = createStationService(provider, { cache: new TtlCache<OpinetStation[]>(600_000) });
    await find(req);
    const n = provider.mock.calls.length;
    await find(req);
    expect(provider.mock.calls.length).toBe(n);
  });

  it("유종이 다르면 따로 부른다", async () => {
    const provider = vi.fn<OpinetProvider>(async () => around5k);
    const find = createStationService(provider, { cache: new TtlCache<OpinetStation[]>(600_000) });
    await find(req);
    const n = provider.mock.calls.length;
    await find({ ...req, fuel: "diesel" });
    expect(provider.mock.calls.length).toBe(n * 2);
    expect(provider.mock.calls.at(-1)?.[1]).toBe("diesel");
  });

  it("하루 예산을 넘으면 부르지 않고 DailyBudgetError", async () => {
    const provider = vi.fn(async () => around5k);
    const find = createStationService(provider, { counter: new DailyCounter(1) });
    await expect(find(req)).rejects.toThrow(DailyBudgetError);
    expect(provider).not.toHaveBeenCalled();
  });

  it("같은 요청이 동시에 와도 오피넷은 한 번만 부르고 예산도 한 번만 쓴다", async () => {
    const provider = vi.fn(async () => around5k);
    const counter = new DailyCounter(100);
    const find = createStationService(provider, { cache: new TtlCache<OpinetStation[]>(600_000), counter });
    await Promise.all([find(req), find(req)]);
    const n = provider.mock.calls.length;
    expect(100 - counter.remaining()).toBe(n);
  });

  it("동시 요청이 함께 예산을 넘지 못한다 (부르기 전에 예약)", async () => {
    const provider = vi.fn(async () => around5k);
    const counter = new DailyCounter(19);
    const find = createStationService(provider, { cache: new TtlCache<OpinetStation[]>(600_000), counter });
    const line = (lng: number) => ({ fuel: "gasoline" as const, routes: [{ provider: "naver" as const, path: [[lng, 36.5], [lng, 37.6]] as [number, number][] }] });
    const results = await Promise.allSettled([find(line(127.0)), find(line(128.0))]);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(provider.mock.calls.length).toBeLessThanOrEqual(19);
  });

  it("시작할 때 캐시에 있던 중심점이 처리 중 만료돼 다시 부르면 그 호출도 예산에서 센다", async () => {
    // 처음 한 번은 캐시에 있다고 답하고 그 뒤로는 없다고 답하는 캐시 (대기 중 만료를 흉내)
    class ExpiringCache extends TtlCache<OpinetStation[]> {
      private seen = new Set<string>();
      override get(key: string) {
        if (this.seen.has(key)) return super.get(key);
        this.seen.add(key);
        return [];
      }
    }
    const provider = vi.fn(async () => around5k);
    const counter = new DailyCounter(100);
    const find = createStationService(provider, { cache: new ExpiringCache(600_000), counter });
    await find(req);
    expect(provider.mock.calls.length).toBeGreaterThan(0);
    expect(100 - counter.remaining()).toBe(provider.mock.calls.length);
  });

  it("일부 중심점만 실패하면 partial, 전부 실패하면 에러", async () => {
    let i = 0;
    const flaky = vi.fn(async () => {
      if (i++ === 0) throw new Error("오피넷 호출 실패 (HTTP 500).");
      return around5k;
    });
    const res = await createStationService(flaky)(req);
    if (flaky.mock.calls.length > 1) expect(res.partial).toBe(true);
    const broken = vi.fn(async () => {
      throw new Error("오피넷 호출 실패 (HTTP 500).");
    });
    await expect(createStationService(broken)(req)).rejects.toThrow(/HTTP 500/);
  });

  it("모든 중심점이 빈 목록이고 오피넷 연결 확인도 안 되면 연결 실패 (키가 막히면 오류 대신 빈 목록을 준다)", async () => {
    // 2026-11-26 잘못된 키로 직접 호출한 응답 모양
    const empty = vi.fn(async () => ({ RESULT: { OIL: [] } }));
    const down = createStationService(empty, { cache: new TtlCache<OpinetStation[]>(600_000), isOpinetUp: async () => false });
    const err = await down(req).catch((e) => e);
    expect(err).toBeInstanceOf(OpinetEmptyError);
    expect(err.message).toMatch(/^오피넷 연결 실패/);
  });

  it("모든 중심점이 빈 목록이어도 오피넷이 살아 있으면 주유소 없음으로 (짧은 경로의 LPG 등)", async () => {
    const empty = vi.fn(async () => ({ RESULT: { OIL: [] } }));
    const up = vi.fn(async () => true);
    const res = await createStationService(empty, { cache: new TtlCache<OpinetStation[]>(600_000), isOpinetUp: up })({ ...req, fuel: "lpg" as const });
    expect(up).toHaveBeenCalledTimes(1);
    expect(res.routes.every((r) => r.stations.length === 0)).toBe(true);
  });

  it("하루 예산은 한국 날짜가 바뀌면 초기화", () => {
    let t = Date.parse("2026-11-25T14:00:00Z"); // KST 23:00
    const c = new DailyCounter(10, () => t);
    c.take(10);
    expect(c.remaining()).toBe(0);
    t = Date.parse("2026-11-25T15:30:00Z"); // KST 다음날 00:30
    expect(c.remaining()).toBe(10);
  });

  it("예산은 하루 한도보다 작다", () => {
    expect(STATION_SEARCH.opinetDailyBudget).toBeLessThan(STATION_SEARCH.opinetDailyLimit);
  });
});

describe("parseStationRequest", () => {
  it("정상 요청", () => {
    const r = parseStationRequest({ fuel: "diesel", routes: [{ provider: "tmap", path: [[127, 37.5], [127.01, 37.5]] }] });
    expect(r.fuel).toBe("diesel");
    expect(r.routes[0].path).toHaveLength(2);
  });

  it.each([
    [{ fuel: "water", routes: [] }],
    [{ fuel: "gasoline", routes: [] }],
    [{ fuel: "gasoline", routes: [{ provider: "kakao", path: [[127, 37.5], [127.01, 37.5]] }] }],
    [{ fuel: "gasoline", routes: [{ provider: "tmap", path: [[0, 0], [1, 1]] }] }],
    [{ fuel: "gasoline", routes: [{ provider: "tmap", path: [[127, 37.5]] }] }],
  ])("잘못된 요청은 BadRequestError %#", (body) => {
    expect(() => parseStationRequest(body)).toThrow(BadRequestError);
  });
});
