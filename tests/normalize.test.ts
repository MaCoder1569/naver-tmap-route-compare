import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { naverPrefetchFixture } from "./helpers/naverFixture";
import { ProviderResponseError, buildPathWithTraffic, dedupeConsecutive, normalizeNaver, normalizeTmap } from "@/lib/normalize";

const read = (p: string) => JSON.parse(readFileSync(new URL(`../fixtures/${p}`, import.meta.url), "utf8"));

describe("normalizeNaver", () => {
  it("첫 묶음 호출(추천·무료·큰길) 응답을 옵션 3개로 만든다", () => {
    expect(normalizeNaver(naverPrefetchFixture()).map((r) => r.option).sort()).toEqual(["bigRoad", "free", "recommend"]);
  });

  const results = normalizeNaver(read("naver/seoul-gangnam_default3.json"));

  it("묶음 응답의 옵션을 각각 RouteResult 로 만들고, 앱에 없는 옵션(trafast)은 건너뛴다", () => {
    expect(results.map((r) => r.option).sort()).toEqual(["free", "recommend"]);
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

describe("혼잡도(traffic)", () => {
  it("네이버 section 의 congestion 을 경로 인덱스 구간으로 옮긴다", () => {
    const raw = read("naver/seoul-gangnam_default3.json");
    const r = normalizeNaver(raw).find((x) => x.option === "recommend")!;
    const sections = raw.route.traoptimal[0].section as { pointIndex: number; pointCount: number; congestion: number }[];
    // 픽스처: 2(서행), 1(원활), 2(서행)
    expect(r.traffic!.map((t) => t.level)).toEqual(sections.map((s) => (s.congestion === 1 ? "smooth" : "slow")));
    for (const [i, t] of r.traffic!.entries()) {
      const s = sections[i];
      // 원본 경로 좌표가 정규화된 경로의 해당 구간 양 끝과 같다
      expect(r.path[t.from]).toEqual(raw.route.traoptimal[0].path[s.pointIndex]);
      expect(r.path[t.to]).toEqual(raw.route.traoptimal[0].path[s.pointIndex + s.pointCount - 1]);
      expect(t.from).toBeLessThan(t.to);
      expect(t.to).toBeLessThan(r.path.length);
    }
  });

  it("중복 점에서 이어지는 선분에 정보가 없으면 버린 길이 0 선분의 혼잡도를 남기지 않는다", () => {
    const out = buildPathWithTraffic([[0, 0], [0, 0], [1, 0], [2, 0]], ["jam", undefined, "slow", undefined]);
    expect(out.path).toHaveLength(3);
    expect(out.traffic).toEqual([{ from: 1, to: 2, level: "slow" }]);
  });

  it("TMAP 응답에 traffic 이 없으면(지금 픽스처) traffic 을 넣지 않는다", () => {
    expect(normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend").traffic).toBeUndefined();
  });

  // TMAP trafficInfo=Y 응답은 아직 실제로 받아 보지 못했다. 아래는 문서에 적힌 모양
  // ([시작, 끝, 혼잡도, 속도], feature 안 좌표 기준)으로 변환 로직만 확인하는 최소 입력이다.
  it("TMAP LineString 의 geometry.traffic 을 이어 붙인 경로 인덱스로 옮긴다", () => {
    const raw = {
      features: [
        { geometry: { type: "Point", coordinates: [0, 0] }, properties: { totalTime: 60, totalDistance: 100, totalFare: 0 } },
        { geometry: { type: "LineString", coordinates: [[0, 0], [1, 0], [2, 0]], traffic: [[0, 2, 4, 5]] } },
        { geometry: { type: "LineString", coordinates: [[2, 0], [3, 0], [4, 0], [5, 0]], traffic: [[0, 1, 1, 40], [1, 3, 2, 15]] } },
      ],
    };
    const r = normalizeTmap(raw, "recommend");
    expect(r.path.map((p) => p[0])).toEqual([0, 1, 2, 3, 4, 5]);
    expect(r.traffic).toEqual([
      { from: 0, to: 2, level: "jam" },
      { from: 2, to: 3, level: "smooth" },
      { from: 3, to: 5, level: "slow" },
    ]);
  });
});
