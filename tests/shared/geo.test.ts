import { distance, point } from "@turf/turf";
import { describe, expect, it } from "vitest";
import {
  katecToWgs84,
  offsetPath,
  pathLengthM,
  positionOnRoute,
  roundCoord,
  samplePath,
  segmentsAlongside,
  wgs84ToKatec,
} from "@/lib/shared/geo";
import type { LngLat } from "@/lib/shared/types";

const meters = (a: LngLat, b: LngLat) => distance(point(a), point(b), { units: "meters" });

// 서울역 → 강남역 근사 좌표 (직선 경로, 테스트용)
const SEOUL_STATION: LngLat = [126.9707, 37.5547];
const GANGNAM_STATION: LngLat = [127.0276, 37.4979];

// 위도 37.5도 위를 동쪽으로 가는 직선 경로
const EAST_LINE: LngLat[] = [
  [127.0, 37.5],
  [127.2, 37.5],
];

describe("KATEC ↔ WGS84", () => {
  it.each([
    ["서울역", SEOUL_STATION],
    ["강남역", GANGNAM_STATION],
    ["부산역", [129.0414, 35.1151] as LngLat],
    ["제주공항", [126.4929, 33.5066] as LngLat],
  ])("%s 왕복 변환 오차 < 1m", (_, coord) => {
    const back = katecToWgs84(wgs84ToKatec(coord));
    expect(meters(coord, back)).toBeLessThan(1);
  });

  it("원점(위도 38, 경도 128) 근처는 false easting/northing(400000, 600000) 근처", () => {
    const [x, y] = wgs84ToKatec([128, 38]);
    // 원점이 Bessel 타원체 기준이라 WGS84와 수백 m 차이가 난다
    expect(Math.abs(x - 400_000)).toBeLessThan(1_000);
    expect(Math.abs(y - 600_000)).toBeLessThan(1_000);
  });

  it("서쪽·남쪽으로 가면 x·y가 줄어든다", () => {
    const [x1, y1] = wgs84ToKatec(SEOUL_STATION);
    const [x2, y2] = wgs84ToKatec(GANGNAM_STATION);
    expect(x2).toBeGreaterThan(x1); // 강남이 동쪽
    expect(y2).toBeLessThan(y1); // 강남이 남쪽
  });
});

describe("samplePath", () => {
  it("3km 간격 + 도착점을 포함한다", () => {
    const total = pathLengthM(EAST_LINE); // 약 17.7km
    const pts = samplePath(EAST_LINE);
    expect(pts[0]).toEqual(EAST_LINE[0]);
    expect(pts.at(-1)).toEqual(EAST_LINE[1]);
    expect(pts).toHaveLength(Math.ceil(total / 3_000) + 1);
    for (let i = 1; i < pts.length - 1; i++) {
      expect(meters(pts[i - 1], pts[i])).toBeCloseTo(3_000, -1);
    }
    // 마지막 간격은 3km 이하
    expect(meters(pts.at(-2)!, pts.at(-1)!)).toBeLessThanOrEqual(3_000 + 1);
  });

  it("장거리면 간격을 늘려 최대 40점으로 제한한다", () => {
    const seoulBusan: LngLat[] = [SEOUL_STATION, [127.5, 36.5], [129.0414, 35.1151]];
    const pts = samplePath(seoulBusan);
    expect(pts.length).toBeLessThanOrEqual(40);
    expect(pts.length).toBeGreaterThanOrEqual(39);
    expect(pts.at(-1)).toEqual(seoulBusan.at(-1));
  });

  it("경로보다 간격이 길면 출발·도착 두 점", () => {
    const short: LngLat[] = [
      [127.0, 37.5],
      [127.001, 37.5],
    ];
    expect(samplePath(short)).toEqual(short);
  });

  it("잘못된 입력은 에러", () => {
    expect(() => samplePath([[127, 37.5]])).toThrow();
    expect(() => samplePath(EAST_LINE, { intervalM: 0 })).toThrow();
    expect(() => samplePath(EAST_LINE, { maxPoints: 1 })).toThrow();
  });
});

describe("positionOnRoute", () => {
  it("경로 북쪽 약 300m 지점: 수직거리 ≈ 300m, 경로상 위치 ≈ 출발점부터의 거리", () => {
    const target: LngLat = [127.1, 37.5 + 300 / 111_000];
    const { distFromRouteM, distAlongRouteM } = positionOnRoute(target, EAST_LINE);
    expect(distFromRouteM).toBeGreaterThan(290);
    expect(distFromRouteM).toBeLessThan(310);
    expect(distAlongRouteM).toBeCloseTo(meters(EAST_LINE[0], [127.1, 37.5]), -2);
  });

  it("경로 위의 점은 수직거리 ≈ 0", () => {
    const { distFromRouteM } = positionOnRoute([127.05, 37.5], EAST_LINE);
    expect(distFromRouteM).toBeLessThan(5);
  });

  it("꺾인 경로에서 두 번째 구간의 위치는 첫 구간 길이를 더한 값", () => {
    const bent: LngLat[] = [
      [127.0, 37.5],
      [127.1, 37.5],
      [127.1, 37.6],
    ];
    const first = meters(bent[0], bent[1]);
    const { distAlongRouteM } = positionOnRoute([127.1, 37.55], bent);
    expect(distAlongRouteM).toBeCloseTo(first + meters(bent[1], [127.1, 37.55]), -1);
  });
});

describe("offsetPath", () => {
  it("동쪽으로 가는 경로를 오른쪽(+)으로 밀면 남쪽으로 약 N m 이동", () => {
    const shifted = offsetPath(EAST_LINE, 20);
    expect(shifted).toHaveLength(EAST_LINE.length);
    for (let i = 0; i < shifted.length; i++) {
      expect(shifted[i][1]).toBeLessThan(EAST_LINE[i][1]);
      expect(meters(shifted[i], EAST_LINE[i])).toBeCloseTo(20, 0);
    }
  });

  it("0이면 원래 좌표 복사본", () => {
    const same = offsetPath(EAST_LINE, 0);
    expect(same).toEqual(EAST_LINE);
    expect(same).not.toBe(EAST_LINE);
  });
});

describe("roundCoord", () => {
  it("기본 소수 3자리", () => {
    expect(roundCoord([126.97071, 37.55468])).toEqual([126.971, 37.555]);
    expect(roundCoord([126.97071, 37.55468], 2)).toEqual([126.97, 37.55]);
  });
});

describe("coverCenters", async () => {
  const { coverCenters, positionOnRoute: pos } = await import("@/lib/shared/geo");
  const { normalizeNaver, normalizeTmap } = await import("@/lib/server/normalize");
  const { readFileSync } = await import("node:fs");
  const read = (p: string) => JSON.parse(readFileSync(new URL(`../../fixtures/${p}`, import.meta.url), "utf8"));
  const naverPath = normalizeNaver(read("naver/seoul-gangnam_default3.json")).find((r) => r.option === "recommend")!.path;
  const tmapPath = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend").path;

  it("경로 위 모든 점이 어떤 중심점에서 4.5km 안이다", () => {
    const { centers, partial } = coverCenters([naverPath, tmapPath]);
    expect(partial).toBe(false);
    for (const path of [naverPath, tmapPath]) {
      for (const p of path) {
        const nearest = Math.min(...centers.map((c) => pos(p, [c, [c[0] + 1e-6, c[1]]]).distFromRouteM));
        expect(nearest).toBeLessThanOrEqual(4_500 + 1);
      }
    }
  });

  it("샘플 사이의 점까지 포함해 경로 위 모든 점이 실제 조회 중심점(반올림 좌표)에서 4.5km 안이다", async () => {
    const { along, length, lineString } = await import("@turf/turf");
    const { roundCoord } = await import("@/lib/shared/geo");
    // 직선 30km: 샘플 사이 가운데 점이 앞뒤 중심점에서 가장 멀다
    const straight: LngLat[] = [[127.0, 37.0], [127.0, 37.27]];
    // 지그재그: 샘플 사이에서 꺾였다 돌아오는 구간
    const zigzag: LngLat[] = Array.from({ length: 120 }, (_, i) => [127.0 + i * 0.0025, 37.0 + (i % 2) * 0.002] as LngLat);
    for (const paths of [[straight], [zigzag], [naverPath, tmapPath]]) {
      const { centers, partial } = coverCenters(paths);
      expect(partial).toBe(false);
      const queried = centers.map((c) => roundCoord(c));
      for (const path of paths) {
        const line = lineString(path);
        const total = length(line, { units: "meters" });
        for (let t = 0; t <= total; t += 25) {
          const p = along(line, t, { units: "meters" }).geometry.coordinates as LngLat;
          const nearest = Math.min(...queried.map((c) => distance(point(c), point(p), { units: "meters" })));
          expect(nearest).toBeLessThanOrEqual(4_500);
        }
      }
    }
  });

  it("서울역→강남역 두 경로를 합쳐도 호출은 몇 번이면 된다 (겹치는 구간 공유)", () => {
    const one = coverCenters([naverPath]).centers.length;
    const both = coverCenters([naverPath, tmapPath]).centers.length;
    expect(one).toBeLessThanOrEqual(3);
    expect(both).toBeLessThan(one * 2 + 1);
    expect(both).toBeLessThanOrEqual(4);
  });

  it("긴 경로는 maxCenters 로 줄이고 partial", () => {
    const long: [number, number][] = [[126.9, 35.0], [126.9, 37.5]]; // 약 278km
    const { centers, partial } = coverCenters([long], { maxCenters: 12 });
    expect(centers).toHaveLength(12);
    expect(partial).toBe(true);
  });
});

describe("offsetPolyline / offsetLngLatPath (지도에서 경로 나란히 그리기)", () => {
  it("화면 좌표에서 진행 방향 오른쪽으로 옮기고 점 개수는 그대로", async () => {
    const { offsetPolyline } = await import("@/components/map/MapAdapter");
    // 오른쪽(+x)으로 가다 아래(+y)로 꺾임. 화면 좌표라 진행 방향 오른쪽 = 처음엔 +y 쪽
    const out = offsetPolyline([[0, 0], [10, 0], [10, 10]], 2);
    expect(out).toHaveLength(3);
    expect(out[0]).toEqual([0, 2]);
    expect(out[2][0]).toBeCloseTo(8);
    // 모서리는 마이터: 두 변 모두에서 2 떨어진 점
    expect(out[1][0]).toBeCloseTo(8);
    expect(out[1][1]).toBeCloseTo(2);
  });

  it("되돌아가는 꺾임에서도 2배 이상 튀지 않는다", async () => {
    const { offsetPolyline } = await import("@/components/map/MapAdapter");
    const out = offsetPolyline([[0, 0], [10, 0], [0, 0.01]], 3);
    expect(Math.hypot(out[1][0] - 10, out[1][1])).toBeLessThanOrEqual(6 + 1e-9);
  });

  it("경위도 경로는 줌에 맞는 m 로 환산해 옮긴다 (동쪽으로 가면 오른쪽 = 남쪽)", async () => {
    const { offsetLngLatPath, metersPerPixel } = await import("@/components/map/MapAdapter");
    const path: [number, number][] = [[127, 37.5], [127.01, 37.5]];
    const out = offsetLngLatPath(path, 4, 14);
    const expectedM = 4 * metersPerPixel(14, 37.5);
    expect(out).toHaveLength(2);
    expect(out[0][0]).toBeCloseTo(127, 6);
    expect((37.5 - out[0][1]) * 111_320).toBeCloseTo(expectedM, 1);
  });
});

describe("segmentsAlongside", () => {
  const highway: [number, number][] = [[126.999, 37], [127.001, 37]];
  it("같은 방향으로 나란히 지나면 같은 길", () => {
    expect(segmentsAlongside([[126.9995, 37.0001], [127.0005, 37.0001]], highway, [{ from: 0, to: 1 }], 30)).toEqual([true]);
  });
  it("반대 방향이나 비스듬히 가로지르는 길은 아니다", () => {
    expect(segmentsAlongside([[127.0005, 37.0001], [126.9995, 37.0001]], highway, [{ from: 0, to: 1 }], 30)).toEqual([false]);
    expect(segmentsAlongside([[127, 36.9995], [127.0001, 37.0005]], highway, [{ from: 0, to: 1 }], 30)).toEqual([false]);
  });
  it("겹치는 구간이 많이 와도 선분은 한 번만 본다", () => {
    const other: [number, number][] = Array.from({ length: 1000 }, (_, i) => [127 + i * 0.0001, 37]);
    const spans = Array.from({ length: 1000 }, () => ({ from: 0, to: 999 }));
    const t = Date.now();
    expect(segmentsAlongside([[127.01, 37], [127.02, 37]], other, spans, 30)).toEqual([true]);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});
