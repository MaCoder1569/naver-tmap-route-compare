// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OptionButtons from "@/components/route/OptionButtons";
import RouteCompareApp from "@/components/RouteCompareApp";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import { ROUTE_OPTIONS, type RouteOptionId } from "@/lib/route/routeOptions";
import type { Place, RouteResult } from "@/lib/shared/types";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import { mockAdapter } from "../helpers/mockAdapter";
import { naverPrefetchFixture } from "../helpers/naverFixture";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(naverPrefetchFixture());
/** 편한길은 첫 묶음에 없어 누를 때 따로 받는다 */
const naverComfort = normalizeNaver(read("naver/seoul-gangnam_comfort-avoidcaronly.json")).filter((r) => r.option === "comfort");
const tmapOpt: Record<string, string> = { recommend: "0", fast: "2", free: "1", highway: "4", shortest: "10" };
const tmap = (id: RouteOptionId): RouteResult => normalizeTmap(read(`tmap/route_seoul-gangnam_opt${tmapOpt[id]}.json`), id);

describe("OptionButtons", () => {
  it("네이버·TMAP 줄은 처음엔 접혀 있고 펼침 버튼으로 연다", () => {
    render(<OptionButtons selection={{ common: "recommend", single: {} }} onSelect={() => {}} />);
    const group = screen.getByRole("group", { name: "경로 옵션" });
    expect(within(group).queryByText("네이버")).toBeNull();
    expect(screen.queryByRole("button", { name: "편한길" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "편한길" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 접기" }));
    expect(screen.queryByRole("button", { name: "편한길" })).toBeNull();
  });

  it("한쪽 옵션이 선택돼 있으면 처음엔 펼쳐 두고, 화살표로 접고 열 수 있다 (선택은 그대로)", () => {
    const onSelect = vi.fn();
    const sel = { common: null, single: { tmap: "highway" } } as const;
    const { rerender } = render(<OptionButtons selection={sel} onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: "고속도로우선" }).getAttribute("aria-pressed")).toBe("true");
    const close = screen.getByRole("button", { name: "네이버·TMAP 옵션 접기" });
    expect(close.hasAttribute("disabled")).toBe(false);
    fireEvent.click(close);
    expect(screen.queryByRole("button", { name: "고속도로우선" })).toBeNull();
    rerender(<OptionButtons selection={sel} onSelect={onSelect} />);
    expect(screen.queryByRole("button", { name: "고속도로우선" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    expect(screen.getByRole("button", { name: "고속도로우선" }).getAttribute("aria-pressed")).toBe("true");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("routeOptions 에서 공통(라벨 없음) / 네이버 / TMAP 줄을 만든다", () => {
    render(<OptionButtons selection={{ common: "recommend", single: {} }} onSelect={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    const group = screen.getByRole("group", { name: "경로 옵션" });
    expect(within(group).queryByText("같이 비교")).toBeNull();
    expect(within(group).getByText("네이버")).toBeDefined();
    expect(within(group).getByText("TMAP")).toBeDefined();
    expect(within(group).queryByText(/만$/)).toBeNull();
    const rows = group.children;
    expect([...rows[0].querySelectorAll("button[aria-pressed]")].map((b) => b.textContent)).toEqual(["추천", "무료", "빠른길"]);
    expect([...rows[1].querySelectorAll("button")].map((b) => b.textContent)).toEqual(["편한길"]);
    expect([...rows[2].querySelectorAll("button")].map((b) => b.textContent)).toEqual(["고속도로우선", "최단거리"]);
    expect(screen.getAllByRole("button")).toHaveLength(ROUTE_OPTIONS.length + 1); // + 펼침 버튼
    expect(screen.getByRole("button", { name: "추천" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("한쪽만 있는 옵션에 다른 공급사 코드를 넣으면 '같이 비교' 줄로 옮겨간다", () => {
    const moved = ROUTE_OPTIONS.map((o) => (o.id === "highway" ? { ...o, naver: "x" } : o));
    render(<OptionButtons selection={{ common: "recommend", single: {} }} onSelect={() => {}} options={moved} />);
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    const rows = screen.getByRole("group").children;
    expect(rows[0].textContent).toContain("고속도로");
    expect(rows[2].textContent).not.toContain("고속도로");
  });
});

describe("옵션 전환", () => {
  const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
  const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

  async function setup() {
    const { adapter, create } = mockAdapter();
    const fetcher = vi.fn<RoutesFetcher>(async (body) => {
      if (!body.options) return { results: [...naver, tmap("recommend")], errors: [] };
      const [opt] = body.options;
      return { results: [...[...naver, ...naverComfort].filter((r) => r.option === opt), ...(tmapOpt[opt] ? [tmap(opt)] : [])], errors: [] };
    });
    render(
      <RouteCompareApp placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)} routesFetcher={fetcher} createAdapter={create} />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await screen.findByRole("button", { name: /^TMAP.* 경로/ });
    return { fetcher, adapter };
  }

  it("공통 옵션은 없는 결과만 부르고, 이미 받은 옵션은 즉시 전환", async () => {
    const { fetcher } = await setup();
    expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "무료" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1][0].options).toEqual(["free"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "무료" }).getAttribute("aria-busy")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "추천" }));
    fireEvent.click(screen.getByRole("button", { name: "무료" }));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "무료" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("빠른길은 네이버를 첫 비교 때 받아 두어 TMAP만 새로 부른다", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "빠른길" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1][0].options).toEqual(["fast"]);
  });

  it("네이버 편한길은 처음 누를 때 한 번 부르고 네이버만 바꾼다 (TMAP 추천은 그대로)", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
    expect(fetcher.mock.calls[1][0].options).toEqual(["comfort"]);
    expect(await screen.findByRole("button", { name: /^네이버 편한길 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /^TMAP 추천 경로/ })).toBeDefined();
    for (const name of ["편한길", "추천"]) expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("true");
    // 눌린 추천을 다시 누르면 편한길이 꺼지고 두 회사 추천만 (새로 부르지 않음, 2026-11-27 사용자)
    fireEvent.click(screen.getByRole("button", { name: "추천" }));
    expect(await screen.findByRole("button", { name: /^네이버 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: "편한길" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "추천" }).getAttribute("aria-pressed")).toBe("true");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("TMAP 옵션도 TMAP만 바꾸고, 공통 옵션을 바꾸면 네이버만 따라간다", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "고속도로우선" }));
    expect(await screen.findByRole("button", { name: /^TMAP 고속도로우선 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /^네이버 추천 경로/ })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "무료" }));
    expect(await screen.findByRole("button", { name: /^네이버 무료 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /^TMAP 고속도로우선 경로/ })).toBeDefined();
    expect(fetcher.mock.calls.map((c) => c[0].options)).toEqual([undefined, ["highway"], ["free"]]);
    // 고속도로우선을 끄면 둘 다 무료, 옵션 이름은 빠진다
    fireEvent.click(screen.getByRole("button", { name: "고속도로우선" }));
    expect(await screen.findByRole("button", { name: /^TMAP 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /^네이버 경로/ })).toBeDefined();
  });

  it("네이버·TMAP 옵션이 둘 다 켜진 채 공통 옵션을 누르면 둘 다 꺼지고 그 옵션으로 같이 비교", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    fireEvent.click(screen.getByRole("button", { name: "최단거리" }));
    expect(await screen.findByRole("button", { name: /^TMAP 최단거리 경로/ })).toBeDefined();
    expect(await screen.findByRole("button", { name: /^네이버 편한길 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: "추천" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "무료" }));
    expect(await screen.findByRole("button", { name: /^네이버 경로/ })).toBeDefined();
    expect(await screen.findByRole("button", { name: /^TMAP 경로/ })).toBeDefined();
    for (const name of ["편한길", "최단거리"]) expect(screen.getByRole("button", { name }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "무료" }).getAttribute("aria-pressed")).toBe("true");
    expect(fetcher.mock.calls.map((c) => c[0].options)).toEqual([undefined, ["comfort"], ["shortest"], ["free"]]);
  });

  it("하나를 끄고 공통 옵션을 누르면 두 경로 모두: 켜 둔 쪽은 그대로, 다른 쪽은 그 옵션", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    fireEvent.click(screen.getByRole("button", { name: "최단거리" }));
    expect(await screen.findByRole("button", { name: /^TMAP 최단거리 경로/ })).toBeDefined();
    const calls = fetcher.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "최단거리" }));
    expect(await screen.findByRole("button", { name: /^TMAP 추천 경로/ })).toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(calls); // 받아 둔 추천이라 호출 없음
    fireEvent.click(screen.getByRole("button", { name: "빠른길" }));
    expect(await screen.findByRole("button", { name: /^TMAP 빠른길 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /^네이버 편한길 경로/ })).toBeDefined();
  });

  it("한쪽 옵션을 모두 끄면 추천 같이 비교로", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    expect(screen.getByRole("button", { name: "추천" }).getAttribute("aria-pressed")).toBe("true");
    expect(await screen.findByRole("button", { name: /^TMAP 경로/ })).toBeDefined();
  });

  it("한쪽을 끌 때 남은 쪽이 실패한 상태여도 다시 부르지 않는다", async () => {
    const { fetcher } = await setup();
    const base = fetcher.getMockImplementation()!;
    fetcher.mockImplementation(async (body, signal) =>
      body.options?.[0] === "comfort" ? { results: [], errors: [{ provider: "naver", options: ["comfort"], message: "실패" }] } : base(body, signal),
    );
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "편한길" }).getAttribute("aria-busy")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "최단거리" }));
    expect(await screen.findByRole("button", { name: /^TMAP.* 경로/ })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "최단거리" }));
    expect(screen.getByRole("button", { name: "편한길" }).getAttribute("aria-pressed")).toBe("true");
    // 켜고 끄는 동안 편한길은 처음 한 번만 불렀다
    expect(fetcher.mock.calls.map((c) => c[0].options)).toEqual([undefined, ["comfort"], ["shortest"]]);
  });
});
