import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/cache";
import { TimeoutError, createRouteService, planTasks, withTimeout } from "@/lib/routeService";
import type { RouteProviders } from "@/lib/routeService";
import type { LngLat, RouteResult } from "@/lib/types";
import { naverPrefetchFixture } from "./helpers/naverFixture";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../fixtures/${p}`, import.meta.url), "utf8"));
const ORIGIN: LngLat = [126.9707, 37.5547];
const DEST: LngLat = [127.0276, 37.4979];

function fakeProviders(overrides: Partial<RouteProviders> = {}): RouteProviders {
  return {
    naver: vi.fn(async () => naverPrefetchFixture()),
    tmap: vi.fn(async () => read("tmap/route_seoul-gangnam_opt0.json")),
    ...overrides,
  };
}

describe("planTasks", () => {
  const providers = fakeProviders();

  it("첫 요청: 네이버는 3옵션 묶음 1번, TMAP은 추천 1번", () => {
    const { tasks } = planTasks({ origin: ORIGIN, destination: DEST }, providers);
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toMatchObject({ provider: "naver", options: ["recommend", "free", "fast"] });
    expect(tasks[1]).toMatchObject({ provider: "tmap", options: ["recommend"] });
  });

  it("providers 를 주면 그 공급사만 부른다 (화면이 공급사마다 따로 요청)", () => {
    const naverOnly = planTasks({ origin: ORIGIN, destination: DEST, providers: ["naver"] }, providers);
    expect(naverOnly.tasks).toHaveLength(1);
    expect(naverOnly.tasks[0]).toMatchObject({ provider: "naver", options: ["recommend", "free", "fast"] });
    expect(naverOnly.wanted.every((w) => w.provider === "naver")).toBe(true);
    const tmapOnly = planTasks({ origin: ORIGIN, destination: DEST, providers: ["tmap"], options: ["free"] }, providers);
    expect(tmapOnly.tasks.map((t) => [t.provider, t.options])).toEqual([["tmap", ["free"]]]);
    expect(planTasks({ origin: ORIGIN, destination: DEST, providers: ["tmap"], options: ["comfort"] }, providers).tasks).toEqual([]);
  });

  it("옵션을 지정하면 그 옵션만 부른다", () => {
    const { tasks } = planTasks({ origin: ORIGIN, destination: DEST, options: ["free"] }, providers);
    expect(tasks.map((t) => t.provider)).toEqual(["naver", "tmap"]);
    expect(tasks[0].options).toEqual(["free"]);
  });

  it("한쪽에만 있는 옵션은 그 공급사만 부른다", () => {
    expect(planTasks({ origin: ORIGIN, destination: DEST, options: ["highway"] }, providers).tasks.map((t) => t.provider)).toEqual(["tmap"]);
    expect(planTasks({ origin: ORIGIN, destination: DEST, options: ["comfort"] }, providers).tasks.map((t) => t.provider)).toEqual(["naver"]);
  });

  it("한쪽 공급사에만 있는 옵션을 섞어 요청하면 공급사별로 해당 옵션만 부른다", () => {
    const { tasks } = planTasks({ origin: ORIGIN, destination: DEST, options: ["free", "comfort", "highway"] }, providers);
    expect(tasks.filter((t) => t.provider === "naver").map((t) => t.options)).toEqual([["free", "comfort"]]);
    expect(tasks.filter((t) => t.provider === "tmap").map((t) => t.options)).toEqual([["free"], ["highway"]]);
  });

  it("캐시에 있는 옵션은 호출 계획에서 빠진다", () => {
    const { wanted, tasks } = planTasks({ origin: ORIGIN, destination: DEST }, providers, (p, o) => p === "naver" && o !== "free");
    expect(wanted).toHaveLength(4);
    expect(tasks.find((t) => t.provider === "naver")?.options).toEqual(["free"]);
  });
});

describe("withTimeout", () => {
  it("시간을 넘기면 TimeoutError 이고 signal 이 abort 된다", async () => {
    let aborted = false;
    const p = withTimeout(
      (signal) =>
        new Promise((resolve) => {
          signal.addEventListener("abort", () => (aborted = true));
          setTimeout(resolve, 1_000);
        }),
      20,
    );
    await expect(p).rejects.toBeInstanceOf(TimeoutError);
    expect(aborted).toBe(true);
  });

  it("시간 안에 끝나면 결과를 돌려준다", async () => {
    await expect(withTimeout(async () => "ok", 100)).resolves.toBe("ok");
  });
});

describe("createRouteService", () => {
  it("두 공급사 결과를 공통 모델로 합친다", async () => {
    const getRoutes = createRouteService(fakeProviders());
    const { results, errors } = await getRoutes({ origin: ORIGIN, destination: DEST });
    expect(errors).toEqual([]);
    expect(results.filter((r: RouteResult) => r.provider === "naver")).toHaveLength(3);
    expect(results.filter((r: RouteResult) => r.provider === "tmap")).toHaveLength(1);
    for (const r of results) expect(r.durationSec).toBeGreaterThan(0);
  });

  it("한쪽이 실패해도 다른 쪽 결과를 돌려주고 errors 에 남긴다", async () => {
    const getRoutes = createRouteService(
      fakeProviders({
        tmap: vi.fn(async () => {
          throw new Error("TMAP 호출 실패 (HTTP 403, INVALID_API_KEY).");
        }),
      }),
    );
    const { results, errors } = await getRoutes({ origin: ORIGIN, destination: DEST });
    expect(results.every((r: RouteResult) => r.provider === "naver")).toBe(true);
    expect(errors).toEqual([
      { provider: "tmap", options: ["recommend"], message: "TMAP 호출 실패 (HTTP 403, INVALID_API_KEY)." },
    ]);
  });

  it("타임아웃도 errors 로 남는다", async () => {
    const getRoutes = createRouteService(
      fakeProviders({ tmap: vi.fn(() => new Promise(() => {})) }),
      { timeoutMs: 20 },
    );
    const { results, errors } = await getRoutes({ origin: ORIGIN, destination: DEST });
    expect(results.length).toBeGreaterThan(0);
    expect(errors[0].provider).toBe("tmap");
    expect(errors[0].message).toMatch(/초 안에 응답이 없습니다/);
  });

  it("같은 요청은 캐시에서 가져와 다시 부르지 않는다", async () => {
    const providers = fakeProviders();
    const getRoutes = createRouteService(providers, { cache: new TtlCache(60_000) });
    await getRoutes({ origin: ORIGIN, destination: DEST });
    await getRoutes({ origin: ORIGIN, destination: DEST });
    expect(providers.naver).toHaveBeenCalledTimes(1);
    expect(providers.tmap).toHaveBeenCalledTimes(1);
  });

  it("첫 요청에서 묶어 받은 네이버 옵션은 이후 옵션 요청에서 다시 부르지 않는다", async () => {
    const providers = fakeProviders();
    const getRoutes = createRouteService(providers, { cache: new TtlCache(60_000) });
    await getRoutes({ origin: ORIGIN, destination: DEST });
    const { results, errors } = await getRoutes({ origin: ORIGIN, destination: DEST, options: ["free"] });
    expect(errors).toEqual([]);
    expect(results.find((r: RouteResult) => r.provider === "naver")?.option).toBe("free");
    // 네이버는 첫 묶음 호출 1번뿐, TMAP은 free 를 새로 부른다
    expect(providers.naver).toHaveBeenCalledTimes(1);
    expect(providers.tmap).toHaveBeenCalledTimes(2);
  });

  it("묶음 응답에 빠진 옵션은 errors 에 남는다", async () => {
    const raw = naverPrefetchFixture();
    delete raw.route.traavoidtoll;
    const getRoutes = createRouteService(fakeProviders({ naver: vi.fn(async () => raw) }));
    const { errors } = await getRoutes({ origin: ORIGIN, destination: DEST });
    expect(errors).toEqual([{ provider: "naver", options: ["free"], message: "응답에 해당 옵션 경로가 없습니다." }]);
  });

  it("실패는 캐시하지 않는다", async () => {
    const tmap = vi
      .fn()
      .mockRejectedValueOnce(new Error("일시 오류"))
      .mockResolvedValue(read("tmap/route_seoul-gangnam_opt0.json"));
    const getRoutes = createRouteService(fakeProviders({ tmap }), { cache: new TtlCache(60_000) });
    expect((await getRoutes({ origin: ORIGIN, destination: DEST })).errors).toHaveLength(1);
    expect((await getRoutes({ origin: ORIGIN, destination: DEST })).errors).toEqual([]);
    expect(tmap).toHaveBeenCalledTimes(2);
  });
});

describe("동시에 같은 경로를 요청할 때", () => {
  it("부르는 중인 호출을 함께 쓴다 (첫 요청 + 옵션 요청 겹침 포함)", async () => {
    const raw = (p: string) => JSON.parse(readFileSync(new URL(`../fixtures/${p}`, import.meta.url), "utf8"));
    let releaseNaver!: () => void;
    const gate = new Promise<void>((r) => (releaseNaver = r));
    const naver = vi.fn(async () => {
      await gate;
      return naverPrefetchFixture();
    });
    const tmap = vi.fn(async (_o: unknown, _d: unknown, opt: string) => raw(`tmap/route_seoul-gangnam_opt${opt}.json`));
    const getRoutes = createRouteService({ naver, tmap }, { timeoutMs: 1_000 });
    const req = { origin: ORIGIN, destination: DEST };
    const a = getRoutes(req);
    const b = getRoutes(req);
    const c = getRoutes({ ...req, options: ["free"] });
    releaseNaver();
    const [ra, rb, rc] = await Promise.all([a, b, c]);
    expect(naver).toHaveBeenCalledTimes(1);
    expect(tmap.mock.calls.map((x) => x[2]).sort()).toEqual(["0", "1"]);
    expect(ra.results).toHaveLength(4);
    expect(rb.results).toHaveLength(4);
    expect(rc.results.map((r) => `${r.provider}:${r.option}`).sort()).toEqual(["naver:free", "tmap:free"]);
    expect([...ra.errors, ...rb.errors, ...rc.errors]).toEqual([]);
  });

  it("기다린 호출이 실패하면 그 요청에도 에러로 알린다", async () => {
    let fail!: (e: Error) => void;
    const naver = vi.fn(() => new Promise<unknown>((_, rej) => (fail = rej)));
    const tmap = vi.fn(async () => ({ type: "FeatureCollection", features: [] }));
    const getRoutes = createRouteService({ naver, tmap }, { timeoutMs: 1_000 });
    const req = { origin: ORIGIN, destination: DEST };
    const a = getRoutes(req);
    const b = getRoutes(req);
    fail(new Error("네이버 호출 실패 (HTTP 500)."));
    const [, rb] = await Promise.all([a, b]);
    expect(naver).toHaveBeenCalledTimes(1);
    expect(rb.errors.some((e) => e.provider === "naver" && e.options.includes("recommend"))).toBe(true);
  });
});
