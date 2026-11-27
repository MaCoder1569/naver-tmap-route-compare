// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OptionButtons from "@/components/OptionButtons";
import RouteCompareApp from "@/components/RouteCompareApp";
import { normalizeNaver, normalizeTmap } from "@/lib/normalize";
import { ROUTE_OPTIONS, type RouteOptionId } from "@/lib/routeOptions";
import type { Place, RouteResult } from "@/lib/types";
import type { RoutesFetcher } from "@/lib/useRouteCompare";
import { mockAdapter } from "./helpers/mockAdapter";
import { naverPrefetchFixture } from "./helpers/naverFixture";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(naverPrefetchFixture());
/** 편한길은 첫 묶음에 없어 누를 때 따로 받는다 */
const naverComfort = normalizeNaver(read("naver/seoul-gangnam_comfort-avoidcaronly.json")).filter((r) => r.option === "comfort");
const tmapOpt: Record<string, string> = { recommend: "0", fast: "2", free: "1", highway: "4", shortest: "10" };
const tmap = (id: RouteOptionId): RouteResult => normalizeTmap(read(`tmap/route_seoul-gangnam_opt${tmapOpt[id]}.json`), id);

describe("OptionButtons", () => {
  it("네이버·TMAP 줄은 처음엔 접혀 있고 펼침 버튼으로 연다", () => {
    render(<OptionButtons selected="recommend" onSelect={() => {}} />);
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

  it("한쪽 옵션이 선택돼 있으면 펼친 채로 둔다", () => {
    render(<OptionButtons selected="highway" onSelect={() => {}} />);
    expect(screen.getByRole("button", { name: "고속도로우선" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("routeOptions 에서 공통(라벨 없음) / 네이버 / TMAP 줄을 만든다", () => {
    render(<OptionButtons selected="recommend" onSelect={() => {}} />);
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
    render(<OptionButtons selected="recommend" onSelect={() => {}} options={moved} />);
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
    // 화면은 공급사마다 따로 요청한다 (body.providers)
    const fetcher = vi.fn<RoutesFetcher>(async (body) => {
      const all = !body.options
        ? [...naver, tmap("recommend")]
        : [...[...naver, ...naverComfort].filter((r) => r.option === body.options![0]), ...(tmapOpt[body.options[0]] ? [tmap(body.options[0])] : [])];
      return { results: all.filter((r) => !body.providers || body.providers.includes(r.provider)), errors: [] };
    });
    render(
      <RouteCompareApp placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)} routesFetcher={fetcher} createAdapter={create} />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await screen.findByRole("button", { name: /TMAP 경로/ });
    return { fetcher, adapter };
  }

  it("공통 옵션은 없는 결과만 부르고, 이미 받은 옵션은 즉시 전환", async () => {
    const { fetcher } = await setup();
    expect(fetcher.mock.calls.map((c) => c[0].providers)).toEqual([["naver"], ["tmap"]]);
    fireEvent.click(screen.getByRole("button", { name: "무료" }));
    // 네이버 무료는 첫 묶음에 있어 TMAP 만 부른다
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(fetcher.mock.calls[2][0]).toMatchObject({ options: ["free"], providers: ["tmap"] });
    await waitFor(() => expect(screen.getByRole("button", { name: "무료" }).getAttribute("aria-busy")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "추천" }));
    fireEvent.click(screen.getByRole("button", { name: "무료" }));
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "무료" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("빠른길은 네이버를 첫 비교 때 받아 두어 TMAP만 새로 부른다", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "빠른길" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(fetcher.mock.calls[2][0]).toMatchObject({ options: ["fast"], providers: ["tmap"] });
  });

  it("네이버 편한길은 처음 누를 때 한 번 부르고 네이버 경로만 보인다", async () => {
    const { fetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "편한길" }));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
    expect(fetcher.mock.calls[2][0]).toMatchObject({ options: ["comfort"], providers: ["naver"] });
    await waitFor(() => expect(screen.queryByRole("button", { name: /TMAP 경로/ })).toBeNull());
    expect(await screen.findByRole("button", { name: /네이버 경로/ })).toBeDefined();
  });

  it("한쪽 옵션은 그 경로 하나만 (카드 1장, 지도에서 다른 경로 제거)", async () => {
    const { adapter } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "네이버·TMAP 옵션 펼치기" }));
    fireEvent.click(screen.getByRole("button", { name: "고속도로우선" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /네이버 경로/ })).toBeNull());
    expect(await screen.findByRole("button", { name: /TMAP 경로/ })).toBeDefined();
    await waitFor(() => expect(adapter.removeRoute).toHaveBeenCalledWith("route:naver"));
  });
});
