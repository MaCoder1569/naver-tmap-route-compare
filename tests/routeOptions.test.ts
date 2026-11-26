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
    expect(getRouteOption("bigRoad")).toMatchObject({ label: "큰길", naver: "tracomfort" });
    expect(getRouteOption("bigRoad").tmap).toBeUndefined();
    expect(getRouteOption("fast")).toMatchObject({ label: "시간", tmap: "2" });
    expect(getRouteOption("fast").naver).toBeUndefined();
    expect(getRouteOption("highway").tmap).toBe("4");
    expect(getRouteOption("highway").naver).toBeUndefined();
    expect(getRouteOption("shortest").tmap).toBe("10");
    expect(getRouteOption("shortest").naver).toBeUndefined();
  });

  it("앱에 없는 API 옵션(trafast, traavoidcaronly, TMAP 3 초보)은 쓰지 않는다", () => {
    const naverCodes = ROUTE_OPTIONS.map((o) => o.naver);
    expect(naverCodes).not.toContain("trafast");
    expect(naverCodes).not.toContain("traavoidcaronly");
    expect(ROUTE_OPTIONS.map((o) => o.tmap)).not.toContain("3");
  });

  it("모든 옵션은 적어도 한 공급사 코드를 가진다", () => {
    for (const o of ROUTE_OPTIONS) expect(o.naver ?? o.tmap, o.id).toBeDefined();
  });

  it("버튼 줄은 공급사 구성에서 자동으로 나뉜다", () => {
    const groups = groupOptionsByScope();
    expect(groups.both.map((o) => o.id)).toEqual(["recommend", "free"]);
    expect(groups.naver.map((o) => o.id)).toEqual(["bigRoad"]);
    expect(groups.tmap.map((o) => o.id)).toEqual(["fast", "highway", "shortest"]);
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
    expect(optionIdFromNaverCode("tracomfort")).toBe("bigRoad");
    expect(optionIdFromNaverCode("none")).toBeUndefined();
  });

  it("기본 옵션과 묶음 호출 옵션은 모두 네이버 코드가 있다", () => {
    expect(DEFAULT_OPTION).toBe("recommend");
    expect(NAVER_PREFETCH_OPTIONS).toEqual(["recommend", "free", "bigRoad"]);
    // 네이버 옵션은 첫 묶음 호출 하나로 전부 받는다
    expect(ROUTE_OPTIONS.filter((o) => o.naver).map((o) => o.id).sort()).toEqual([...NAVER_PREFETCH_OPTIONS].sort());
    for (const id of NAVER_PREFETCH_OPTIONS) expect(getRouteOption(id).naver).toBeDefined();
  });
});
