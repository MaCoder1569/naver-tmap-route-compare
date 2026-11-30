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
  bothSingle,
  isOptionOn,
  selectedPairs,
  showsOptionLabel,
  toggleOption,
  type RouteOptionId,
  type RouteSelection,
} from "@/lib/route/routeOptions";

describe("lib/route/routeOptions", () => {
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
    const pairs = (s: RouteSelection) => selectedPairs(s).map((x) => `${x.provider}:${x.option}`);

    it("공통 옵션만 있으면 두 회사를 같은 옵션으로", () => {
      expect(DEFAULT_SELECTION).toEqual(sel("recommend"));
      expect(pairs(toggleOption(DEFAULT_SELECTION, "free"))).toEqual(["naver:free", "tmap:free"]);
    });

    it("한쪽 옵션을 켜면 그 회사만 바꾸고 다른 회사는 공통 옵션 그대로", () => {
      const next = toggleOption(DEFAULT_SELECTION, "comfort");
      expect(next).toEqual(sel("recommend", { naver: "comfort" }));
      expect(pairs(next)).toEqual(["naver:comfort", "tmap:recommend"]);
      expect(pairs(toggleOption(sel("fast"), "shortest"))).toEqual(["naver:fast", "tmap:shortest"]);
    });

    it("공통 옵션을 바꿔도 켜 둔 한쪽 옵션은 그대로, 끄면 공통 옵션으로", () => {
      const mixed = sel("recommend", { naver: "comfort" });
      expect(pairs(toggleOption(mixed, "free"))).toEqual(["naver:comfort", "tmap:free"]);
      expect(pairs(toggleOption(mixed, "comfort"))).toEqual(["naver:recommend", "tmap:recommend"]);
    });

    it("두 회사 모두 한쪽 옵션일 때 공통 옵션을 누르면 한쪽 옵션을 모두 끄고 같이 비교", () => {
      const both = toggleOption(sel("recommend", { naver: "comfort" }), "shortest");
      expect(pairs(both)).toEqual(["naver:comfort", "tmap:shortest"]);
      expect(bothSingle(both)).toBe(true);
      expect(isOptionOn(both, "recommend")).toBe(false);
      expect(toggleOption(both, "free")).toEqual(sel("free"));
      expect(toggleOption(both, "recommend")).toEqual(sel("recommend"));
      // 하나를 끄면 그 회사는 공통 옵션으로, 이때 공통 옵션을 누르면 켜 둔 쪽은 그대로
      const one = toggleOption(both, "shortest");
      expect(pairs(one)).toEqual(["naver:comfort", "tmap:recommend"]);
      expect(isOptionOn(one, "recommend")).toBe(true);
      expect(pairs(toggleOption(one, "fast"))).toEqual(["naver:comfort", "tmap:fast"]);
      // 같은 회사 다른 옵션은 바꿔 끼움
      expect(pairs(toggleOption(both, "highway"))).toEqual(["naver:comfort", "tmap:highway"]);
    });

    it("이미 눌린 공통 옵션을 다시 누르면 한쪽 옵션을 끄고 그 옵션으로 같이 비교", () => {
      expect(toggleOption(sel("recommend", { naver: "comfort" }), "recommend")).toEqual(sel("recommend"));
      expect(toggleOption(sel("free", { tmap: "highway" }), "free")).toEqual(sel("free"));
      expect(toggleOption(sel("recommend"), "recommend")).toEqual(sel("recommend"));
    });

    it("카드 옵션 이름은 한쪽 옵션이 켜져 있을 때만", () => {
      expect(showsOptionLabel(sel("recommend"))).toBe(false);
      expect(showsOptionLabel(sel("recommend", { naver: "comfort" }))).toBe(true);
    });
  });
});
