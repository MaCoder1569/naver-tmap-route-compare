import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// M1에서 실제 API 호출로 저장한 픽스처의 형태를 고정한다.
// M3의 lib/normalize.ts 는 여기서 확인한 필드만 사용한다.

const dir = new URL("../fixtures/", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(path, dir), "utf8"));

describe("픽스처 공통", () => {
  const files = ["naver", "tmap", "opinet"].flatMap((p) =>
    readdirSync(new URL(`${p}/`, dir)).filter((f) => f.endsWith(".json")).map((f) => `${p}/${f}`),
  );

  it.each(files)("%s 에 키·인증 헤더 이름이 없다", (file) => {
    const text = readFileSync(new URL(file, dir), "utf8");
    expect(text).not.toMatch(/x-ncp-apigw-api-key|appKey|certkey/i);
  });
});

describe("네이버 Directions 5 응답", () => {
  const data = read("naver/seoul-gangnam_default3.json");

  it("3옵션 묶음 호출이면 route에 세 옵션이 모두 온다", () => {
    expect(data.code).toBe(0);
    expect(Object.keys(data.route).sort()).toEqual(["traavoidtoll", "trafast", "traoptimal"]);
  });

  it("summary: 거리(m)·시간(ms)·통행료·택시비·유류비", () => {
    const { summary } = data.route.traoptimal[0];
    expect(summary.distance).toBeGreaterThan(5_000);
    // duration 은 ms (서울역→강남역이 10분~2시간 사이)
    expect(summary.duration).toBeGreaterThan(10 * 60 * 1_000);
    expect(summary.duration).toBeLessThan(2 * 60 * 60 * 1_000);
    for (const key of ["tollFare", "taxiFare", "fuelPrice"]) {
      expect(typeof summary[key], key).toBe("number");
    }
  });

  it("path 는 [lng, lat] 배열이고 출발지 근처에서 시작한다", () => {
    const { path } = data.route.traoptimal[0];
    expect(path.length).toBeGreaterThan(10);
    const [lng, lat] = path[0];
    expect(lng).toBeCloseTo(126.97, 1);
    expect(lat).toBeCloseTo(37.55, 1);
  });

  it("tracomfort, traavoidcaronly 옵션도 응답한다", () => {
    const other = read("naver/seoul-gangnam_comfort-avoidcaronly.json");
    expect(other.code).toBe(0);
    expect(Object.keys(other.route).sort()).toEqual(["traavoidcaronly", "tracomfort"]);
  });
});

describe("오피넷 aroundAll.do 응답", () => {
  const data = read("opinet/around_seoul-station_B027.json");
  const stations = data.RESULT.OIL as Array<Record<string, unknown>>;

  it("RESULT.OIL 에 주유소 목록이 온다", () => {
    expect(stations.length).toBeGreaterThan(0);
    for (const s of stations) {
      expect(typeof s.UNI_ID).toBe("string");
      expect(typeof s.OS_NM).toBe("string");
      expect(typeof s.POLL_DIV_CD).toBe("string");
      expect(typeof s.PRICE).toBe("number");
      expect(typeof s.DISTANCE).toBe("number");
    }
  });

  it("좌표는 KATEC 이고, lib/geo 로 변환한 요청점과의 평면거리가 응답 DISTANCE 와 1m 이내로 맞는다", async () => {
    const { wgs84ToKatec } = await import("@/lib/geo");
    // scripts/check-opinet.sh 의 요청점 (서울역)
    const [x0, y0] = wgs84ToKatec([126.9707, 37.5547]);
    for (const s of stations) {
      const d = Math.hypot((s.GIS_X_COOR as number) - x0, (s.GIS_Y_COOR as number) - y0);
      expect(Math.abs(d - (s.DISTANCE as number))).toBeLessThan(1);
    }
  });
});
