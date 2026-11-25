import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ProviderResponseError, dedupeConsecutive, normalizeNaver, normalizeTmap } from "@/lib/normalize";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../fixtures/${p}`, import.meta.url), "utf8"));

describe("normalizeNaver", () => {
  const results = normalizeNaver(read("naver/seoul-gangnam_default3.json"));

  it("묶음 응답의 옵션 3개를 각각 RouteResult 로 만든다", () => {
    expect(results.map((r) => r.option).sort()).toEqual(["fast", "free", "recommend"]);
    expect(new Set(results.map((r) => r.provider))).toEqual(new Set(["naver"]));
  });

  it("duration 은 ms → s 로 바꾼다", () => {
    const raw = read("naver/seoul-gangnam_default3.json");
    const recommend = results.find((r) => r.option === "recommend")!;
    expect(recommend.durationSec).toBe(Math.round(raw.route.traoptimal[0].summary.duration / 1000));
    expect(recommend.durationSec).toBeLessThan(raw.route.traoptimal[0].summary.duration);
  });

  it("거리·통행료·유류비와 [lng, lat] 경로를 담는다", () => {
    const r = results[0];
    expect(r.distanceM).toBeGreaterThan(5_000);
    expect(r.tollFare).toBe(0);
    expect(r.fuelPrice).toBeGreaterThan(0);
    expect(r.path.length).toBeGreaterThan(10);
    expect(r.path[0][0]).toBeCloseTo(126.97, 1);
  });

  it("code 가 0이 아니면 에러", () => {
    expect(() => normalizeNaver({ code: 1, message: "실패" })).toThrow(ProviderResponseError);
    expect(() => normalizeNaver(null)).toThrow(ProviderResponseError);
  });

  it("모르는 option 코드는 건너뛴다", () => {
    expect(normalizeNaver({ code: 0, route: { unknownOption: [{ summary: {}, path: [] }] } })).toEqual([]);
  });
});

describe("normalizeTmap", () => {
  const result = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");

  it("초·미터 그대로 쓰고 LineString 들을 이어 붙인다", () => {
    const raw = read("tmap/route_seoul-gangnam_opt0.json");
    const p = raw.features[0].properties;
    expect(result).toMatchObject({
      provider: "tmap",
      option: "recommend",
      durationSec: p.totalTime,
      distanceM: p.totalDistance,
      tollFare: p.totalFare,
    });
    expect(result.path[0][0]).toBeCloseTo(126.97, 1);
    expect(result.path.at(-1)![0]).toBeCloseTo(127.03, 1);
  });

  it("구간 사이 중복 좌표를 제거한다", () => {
    const raw = read("tmap/route_seoul-gangnam_opt0.json");
    const total = raw.features
      .filter((f: { geometry: { type: string } }) => f.geometry.type === "LineString")
      .reduce((n: number, f: { geometry: { coordinates: unknown[] } }) => n + f.geometry.coordinates.length, 0);
    expect(result.path.length).toBeLessThan(total);
    for (let i = 1; i < result.path.length; i++) {
      expect(result.path[i]).not.toEqual(result.path[i - 1]);
    }
  });

  it("features 가 없으면 에러", () => {
    expect(() => normalizeTmap({ features: [] }, "recommend")).toThrow(ProviderResponseError);
    expect(() => normalizeTmap({ features: [{ properties: {}, geometry: { type: "Point" } }] }, "recommend")).toThrow(
      ProviderResponseError,
    );
  });
});

describe("dedupeConsecutive", () => {
  it("연속으로 같은 좌표만 합친다", () => {
    expect(
      dedupeConsecutive([
        [1, 1],
        [1, 1],
        [2, 2],
        [1, 1],
      ]),
    ).toEqual([
      [1, 1],
      [2, 2],
      [1, 1],
    ]);
  });
});
