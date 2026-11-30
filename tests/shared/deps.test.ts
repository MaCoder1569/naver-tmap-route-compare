import { length, lineString } from "@turf/turf";
import proj4 from "proj4";
import { describe, expect, it } from "vitest";

// M2(lib/shared/geo.ts)에서 쓸 라이브러리가 설치·번들되는지 확인하는 스모크 테스트
describe("지리 라이브러리", () => {
  it("proj4: WGS84 → Web Mercator 변환", () => {
    const [x, y] = proj4("EPSG:4326", "EPSG:3857", [127, 37.5]);
    expect(x).toBeCloseTo(14137575.33, 0);
    expect(y).toBeCloseTo(4509031.39, 0);
  });

  it("turf: 경도 1도(적도) ≈ 111.2km", () => {
    const km = length(lineString([[0, 0], [1, 0]]), { units: "kilometers" });
    expect(km).toBeCloseTo(111.19, 1);
  });
});
