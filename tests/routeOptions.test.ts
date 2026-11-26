import { describe, expect, it } from "vitest";
import {
  DEFAULT_OPTION,
  NAVER_PREFETCH_OPTIONS,
  ROUTE_OPTIONS,
  getRouteOption,
  groupOptionsByScope,
  isRouteOptionId,
  optionIdFromNaverCode,
  scopeOf,
} from "@/lib/routeOptions";

describe("lib/routeOptions", () => {
  it("DESIGN 3.5 표와 같은 매핑", () => {
    expect(getRouteOption("recommend")).toMatchObject({ naver: "traoptimal", tmap: "0" });
    expect(getRouteOption("free")).toMatchObject({ naver: "traavoidtoll", tmap: "1" });
    expect(getRouteOption("fast")).toMatchObject({ label: "빠른길", naver: "trafast", tmap: "2" });
    expect(getRouteOption("comfort")).toMatchObject({ label: "편한길", naver: "tracomfort" });
    expect(getRouteOption("comfort").tmap).toBeUndefined();
    expect(getRouteOption("highway").tmap).toBe("4");
    expect(getRouteOption("highway").naver).toBeUndefined();
    expect(getRouteOption("shortest").tmap).toBe("10");
    expect(getRouteOption("shortest").naver).toBeUndefined();
  });

  it("사용자가 고르지 않은 옵션(traavoidcaronly, TMAP 3·12·19)은 쓰지 않는다", () => {
    expect(ROUTE_OPTIONS.map((o) => o.naver)).not.toContain("traavoidcaronly");
    for (const code of ["3", "12", "19"]) expect(ROUTE_OPTIONS.map((o) => o.tmap)).not.toContain(code);
  });

  it("모든 옵션은 적어도 한 공급사 코드를 가진다", () => {
    for (const o of ROUTE_OPTIONS) expect(o.naver ?? o.tmap, o.id).toBeDefined();
  });

  it("버튼 줄은 공급사 구성에서 자동으로 나뉜다", () => {
    const groups = groupOptionsByScope();
    expect(groups.both.map((o) => o.id)).toEqual(["recommend", "free", "fast"]);
    expect(groups.naver.map((o) => o.id)).toEqual(["comfort"]);
    expect(groups.tmap.map((o) => o.id)).toEqual(["highway", "shortest"]);
  });

  it("한쪽만 있던 옵션에 다른 공급사 코드를 넣으면 '같이 비교'로 옮겨간다", () => {
    const moved = ROUTE_OPTIONS.map((o) => (o.id === "highway" ? { ...o, naver: "trahighway" } : o));
    const groups = groupOptionsByScope(moved);
    expect(groups.both.map((o) => o.id)).toContain("highway");
    expect(groups.tmap.map((o) => o.id)).not.toContain("highway");
  });

  it("scopeOf / isRouteOptionId / optionIdFromNaverCode", () => {
    expect(scopeOf(getRouteOption("recommend"))).toBe("both");
    expect(scopeOf(getRouteOption("highway"))).toBe("tmap");
    expect(isRouteOptionId("recommend")).toBe(true);
    expect(isRouteOptionId("nope")).toBe(false);
    expect(optionIdFromNaverCode("tracomfort")).toBe("comfort");
    expect(optionIdFromNaverCode("none")).toBeUndefined();
  });

  it("기본 옵션과 묶음 호출 옵션은 모두 네이버 코드가 있다", () => {
    expect(DEFAULT_OPTION).toBe("recommend");
    expect(NAVER_PREFETCH_OPTIONS).toEqual(["recommend", "free", "fast"]);
    for (const id of NAVER_PREFETCH_OPTIONS) expect(getRouteOption(id).naver).toBeDefined();
  });
});
