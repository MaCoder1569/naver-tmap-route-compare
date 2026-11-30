import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// M1에서 실제 API 호출로 저장한 픽스처의 형태를 고정한다.
// M3의 lib/server/normalize.ts 는 여기서 확인한 필드만 사용한다.

const dir = new URL("../../fixtures/", import.meta.url);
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

  it("좌표는 KATEC 이고, lib/shared/geo 로 변환한 요청점과의 평면거리가 응답 DISTANCE 와 1m 이내로 맞는다", async () => {
    const { wgs84ToKatec } = await import("@/lib/shared/geo");
    // scripts/check-opinet.sh 의 요청점 (서울역)
    const [x0, y0] = wgs84ToKatec([126.9707, 37.5547]);
    for (const s of stations) {
      const d = Math.hypot((s.GIS_X_COOR as number) - x0, (s.GIS_Y_COOR as number) - y0);
      expect(Math.abs(d - (s.DISTANCE as number))).toBeLessThan(1);
    }
  });
});

describe("TMAP 자동차 경로 응답", () => {
  const options = [0, 1, 2, 3, 4, 10];
  const load = (opt: number) => read(`tmap/route_seoul-gangnam_opt${opt}.json`);

  it.each(options)("searchOption=%i: features[0].properties 에 총시간(s)·거리(m)·요금", (opt) => {
    const data = load(opt);
    expect(data.type).toBe("FeatureCollection");
    const p = data.features[0].properties;
    // 서울역→강남역: 10분~2시간(초), 5~30km
    expect(p.totalTime).toBeGreaterThan(600);
    expect(p.totalTime).toBeLessThan(7_200);
    expect(p.totalDistance).toBeGreaterThan(5_000);
    expect(p.totalDistance).toBeLessThan(30_000);
    expect(typeof p.totalFare).toBe("number");
    expect(typeof p.taxiFare).toBe("number");
  });

  it("LineString 좌표는 [lng, lat] 이고, 이어 붙이면 출발지 근처에서 도착지 근처까지 간다", () => {
    const lines = load(0).features.filter((f: { geometry: { type: string } }) => f.geometry.type === "LineString");
    const coords: [number, number][] = lines.flatMap((f: { geometry: { coordinates: [number, number][] } }) => f.geometry.coordinates);
    expect(coords[0][0]).toBeCloseTo(126.97, 1);
    expect(coords[0][1]).toBeCloseTo(37.55, 1);
    expect(coords.at(-1)![0]).toBeCloseTo(127.03, 1);
    expect(coords.at(-1)![1]).toBeCloseTo(37.5, 1);
  });

  it("2(최소시간)가 가장 빠르고 10(최단거리)이 가장 짧다", () => {
    const props = options.map((o) => ({ o, ...load(o).features[0].properties }));
    const fastest = props.reduce((a, b) => (b.totalTime < a.totalTime ? b : a));
    const shortest = props.reduce((a, b) => (b.totalDistance < a.totalDistance ? b : a));
    expect(fastest.o).toBe(2);
    expect(shortest.o).toBe(10);
  });
});

describe("TMAP POI 검색 응답", () => {
  const data = read("tmap/pois_gangnam.json");

  it("searchPoiInfo.pois.poi[] 에 이름과 좌표(문자열)가 온다", () => {
    const pois = data.searchPoiInfo.pois.poi;
    expect(pois.length).toBeGreaterThan(0);
    const first = pois[0];
    expect(first.name).toContain("강남역");
    expect(Number(first.frontLon)).toBeCloseTo(127.03, 1);
    expect(Number(first.frontLat)).toBeCloseTo(37.5, 1);
  });
});
