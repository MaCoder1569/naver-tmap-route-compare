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
  DEFAULT_SELECTION,
  isOptionOn,
  selectedPairs,
  showsOptionLabel,
  toggleOption,
  type RouteOptionId,
  type RouteSelection,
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

  describe("toggleOption (2026-11-27 사용자)", () => {
    const sel = (common: RouteOptionId | null, single: RouteSelection["single"] = {}): RouteSelection => ({ common, single });

    it("공통 옵션만 있으면 두 회사를 같은 옵션으로", () => {
      expect(DEFAULT_SELECTION).toEqual(sel("recommend"));
      expect(toggleOption(DEFAULT_SELECTION, "free")).toEqual(sel("free"));
      expect(selectedPairs(sel("free"))).toEqual([{ provider: "naver", option: "free" }, { provider: "tmap", option: "free" }]);
    });

    it("같이 비교 중 한쪽 옵션을 켜면 그 회사만", () => {
      const next = toggleOption(DEFAULT_SELECTION, "comfort");
      expect(next).toEqual(sel(null, { naver: "comfort" }));
      expect(selectedPairs(next)).toEqual([{ provider: "naver", option: "comfort" }]);
    });

    it("한쪽 옵션 + 공통 옵션: 네이버 편한길 vs TMAP 추천, 편한길 끄면 둘 다 추천", () => {
      const mixed = toggleOption(sel(null, { naver: "comfort" }), "recommend");
      expect(selectedPairs(mixed)).toEqual([{ provider: "naver", option: "comfort" }, { provider: "tmap", option: "recommend" }]);
      const off = toggleOption(mixed, "comfort");
      expect(selectedPairs(off)).toEqual([{ provider: "naver", option: "recommend" }, { provider: "tmap", option: "recommend" }]);
      // 공통 옵션을 바꿔도 켜 둔 한쪽 옵션은 그대로
      expect(selectedPairs(toggleOption(mixed, "free"))).toEqual([{ provider: "naver", option: "comfort" }, { provider: "tmap", option: "free" }]);
    });

    it("한쪽 옵션끼리는 겹치고, 다시 누르면 그 회사만 빠진다", () => {
      const both = toggleOption(sel(null, { naver: "comfort" }), "shortest");
      expect(both).toEqual(sel(null, { naver: "comfort", tmap: "shortest" }));
      expect(toggleOption(both, "shortest")).toEqual(sel(null, { naver: "comfort" }));
      expect(toggleOption(both, "highway")).toEqual(sel(null, { naver: "comfort", tmap: "highway" }));
    });

    it("아무것도 안 보이게 되면 추천 같이 비교로", () => {
      expect(toggleOption(sel(null, { naver: "comfort" }), "comfort")).toEqual(DEFAULT_SELECTION);
    });

    it("카드 옵션 이름은 두 회사가 다르거나 한쪽 옵션일 때만", () => {
      expect(showsOptionLabel(sel("recommend"))).toBe(false);
      expect(showsOptionLabel(sel("recommend", { naver: "comfort" }))).toBe(true);
      expect(showsOptionLabel(sel(null, { tmap: "shortest" }))).toBe(true);
    });

    it("눌린 버튼", () => {
      expect(isOptionOn(DEFAULT_SELECTION, "recommend")).toBe(true);
      const mixed = sel("recommend", { naver: "comfort" });
      expect(isOptionOn(mixed, "recommend")).toBe(true);
      expect(isOptionOn(mixed, "comfort")).toBe(true);
      expect(isOptionOn(mixed, "free")).toBe(false);
      expect(isOptionOn(sel(null, { naver: "comfort" }), "recommend")).toBe(false);
    });
  });
});
