import { distance, point } from "@turf/turf";
import { describe, expect, it } from "vitest";
import {
  katecToWgs84,
  offsetPath,
  pathLengthM,
  positionOnRoute,
  roundCoord,
  samplePath,
  wgs84ToKatec,
} from "@/lib/geo";
import type { LngLat } from "@/lib/types";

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
