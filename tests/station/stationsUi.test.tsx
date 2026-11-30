// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RouteCompareApp from "@/components/RouteCompareApp";
import StationSheet from "@/components/station/StationSheet";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { StationsResponse } from "@/lib/station/stationService";
import type { GasStation, Place, RouteStations } from "@/lib/shared/types";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import type { StationsFetcher } from "@/lib/station/useStations";
import { mockAdapter } from "../helpers/mockAdapter";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
const tmap0 = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");
const tmap2 = normalizeTmap(read("tmap/route_seoul-gangnam_opt2.json"), "fast");

const st = (id: string, price: number, along: number, fuel = "gasoline"): GasStation => ({
  id, name: `${id}주유소`, brand: "S-OIL", lng: 126.97 + along / 1e4, lat: 37.55, prices: { [fuel]: price }, distFromRouteM: 50, distAlongRouteM: along,
});

function response(fuel: "gasoline" | "diesel"): StationsResponse {
  const routes: RouteStations[] = [
    { provider: "naver", stations: [st("가", 1900, 500, fuel), st("나", 1700, 3000, fuel)] },
    { provider: "tmap", stations: [st("나", 1700, 3500, fuel), st("다", 1800, 800, fuel)] },
  ];
  return { routes, fuel, partial: false, fetchedAt: "2026-11-25T06:30:00Z" };
}

const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

async function setup() {
  const { adapter, create } = mockAdapter();
  const routesFetcher = vi.fn<RoutesFetcher>(async (body) =>
    body.options ? { results: [...naver.filter((r) => r.option === "fast"), tmap2], errors: [] } : { results: [...naver, tmap0], errors: [] },
  );
  const stationsFetcher = vi.fn<StationsFetcher>(async (body) => response(body.fuel as "gasoline" | "diesel"));
  render(
    <RouteCompareApp
      avgFetcher={() => new Promise(() => {})}
      placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
      routesFetcher={routesFetcher}
      stationsFetcher={stationsFetcher}
      createAdapter={create}
    />,
  );
  for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
  }
  fireEvent.click(screen.getByRole("button", { name: "검색" }));
  await screen.findByRole("button", { name: /TMAP 경로/ });
  return { adapter, stationsFetcher };
}

const stationMarkerIds = (calls: unknown[][]) => [...new Set(calls.map((c) => c[0] as string).filter((id) => id.startsWith("station:")))];

describe("주유소 화면", () => {
  it("버튼을 누르기 전에는 부르지 않고, 누르면 보이는 경로로 한 번 부른다", async () => {
    const { adapter, stationsFetcher } = await setup();
    expect(stationsFetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    expect(stationsFetcher).toHaveBeenCalledTimes(1);
    const body = stationsFetcher.mock.calls[0][0];
    expect(body.fuel).toBe("diesel");
    expect(body.routes.map((r) => r.provider)).toEqual(["naver", "tmap"]);
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls).sort()).toEqual(["station:가", "station:나", "station:다"]));
  });

  it("두 경로 공유 주유소는 양쪽 색, 최저가 표시", async () => {
    const { adapter } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls)).toHaveLength(3));
    const html = (id: string) => adapter.addMarker.mock.calls.filter((c) => c[0] === id).at(-1)![2].html as string;
    // 최저가 마커: 빨강·글자 없이 굵은 노란 테두리, 두 경로 색은 바깥 고리로
    expect(html("station:나")).toContain("0 0 0 2px #03c75a,0 0 0 4px #2563eb");
    expect(html("station:나")).toContain("4px solid #facc15");
    expect(html("station:나")).not.toContain("#ef4444");
    expect(html("station:가")).not.toContain("최저");
  });

  it("마커를 누르면 팝업 (상호·가격·경로상 위치)", async () => {
    const { adapter } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls)).toHaveLength(3));
    const call = adapter.addMarker.mock.calls.find((c) => c[0] === "station:나")!;
    act(() => call[2].onClick!());
    await waitFor(() => expect(adapter.openPopup).toHaveBeenCalled());
    const el = adapter.openPopup.mock.calls.at(-1)![1] as HTMLElement;
    await waitFor(() => expect(el.textContent).toContain("나 주유소"));
    expect(el.textContent).toContain("1,700원");
    expect(el.textContent).toContain("네이버 경로 출발 후 3.0km");
    expect(el.textContent).toContain("TMAP 경로 출발 후 3.5km");
  });

  it("유종을 바꾸면 다시 불러온다", async () => {
    const { stationsFetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    await waitFor(() => expect(stationsFetcher).toHaveBeenCalledTimes(2));
    expect(stationsFetcher.mock.calls[1][0].fuel).toBe("gasoline");
  });

  it("불러오는 중에 유종을 바꾸면 새 유종으로 다시 부르고 이전 응답은 버린다", async () => {
    const { adapter, create } = mockAdapter();
    const pending: { fuel: string; resolve: (r: StationsResponse) => void; signal: AbortSignal }[] = [];
    const stationsFetcher = vi.fn<StationsFetcher>(
      (body, signal) => new Promise<StationsResponse>((r) => pending.push({ fuel: body.fuel, resolve: r, signal })),
    );
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [...naver, tmap0], errors: [] })}
        stationsFetcher={stationsFetcher}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    fireEvent.click(await screen.findByRole("button", { name: "주유소 보기" }));
    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    expect(stationsFetcher).toHaveBeenCalledTimes(2);
    expect(pending[0].signal.aborted).toBe(true);
    await act(async () => pending[0].resolve(response("diesel")));
    await act(async () => pending[1].resolve(response("gasoline")));
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls)).toHaveLength(3));
    const call = adapter.addMarker.mock.calls.find((c) => c[0] === "station:나")!;
    act(() => call[2].onClick!());
    const el = adapter.openPopup.mock.calls.at(-1)![1] as HTMLElement;
    await waitFor(() => expect(el.textContent).toContain("휘발유"));
  });

  it("옵션을 바꾸면 주유소 표시를 지우고, 다시 누르면 현재 경로로 부른다", async () => {
    const { adapter, stationsFetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls)).toHaveLength(3));
    fireEvent.click(screen.getByRole("button", { name: "빠른길" }));
    await waitFor(() => expect(adapter.removeMarker).toHaveBeenCalledWith("station:가"));
    expect(screen.getByRole("button", { name: "주유소 보기" })).toBeDefined();
    await waitFor(() => expect(screen.getByRole("button", { name: "주유소 보기" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await waitFor(() => expect(stationsFetcher).toHaveBeenCalledTimes(2));
    expect(stationsFetcher.mock.calls[1][0].routes.find((r) => r.provider === "tmap")!.path).toEqual(tmap2.path);
  });

  it("숨겼다 다시 보기, 유종 되돌리기, 옵션 되돌리기는 받아 둔 결과를 다시 쓴다 (오피넷 절약)", async () => {
    const { stationsFetcher } = await setup();
    const show = () => fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    show();
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("button", { name: "주유소 숨기기" }));
    show();
    await screen.findByRole("button", { name: "주유소 숨기기" });
    expect(stationsFetcher).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    await waitFor(() => expect(stationsFetcher).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("radio", { name: "경유" }));
    await waitFor(() => expect(screen.getAllByText(/1,700/).length).toBeGreaterThan(0));
    expect(stationsFetcher).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "빠른길" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "주유소 보기" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "추천" }));
    show();
    await screen.findByRole("button", { name: "주유소 숨기기" });
    expect(stationsFetcher).toHaveBeenCalledTimes(2);
  });

  it("주유소 보기를 누르면 유종은 경유로 시작한다", async () => {
    const { stationsFetcher } = await setup();
    expect(screen.queryByRole("radiogroup", { name: "유종" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    await waitFor(() => expect(stationsFetcher).toHaveBeenCalledTimes(2));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("button", { name: "주유소 숨기기" }));
    expect(screen.queryByRole("radiogroup", { name: "유종" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    expect(screen.getByRole("radio", { name: "경유" }).getAttribute("aria-checked")).toBe("true");
    expect(stationsFetcher).toHaveBeenCalledTimes(2);
  });

  it("다시 검색하면 이전 검색에서 받은 주유소 결과는 버리고 새로 부른다", async () => {
    const { stationsFetcher } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "주유소 보기" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    expect(stationsFetcher).toHaveBeenCalledTimes(2);
  });

  it("최저가가 먼저(경로별 싼 5곳, 안내 문구), 전체는 처음 5곳 + 펼치기 (다시 부르지 않음)", async () => {
    const { adapter, create } = mockAdapter();
    const many: StationsResponse = {
      routes: [{ provider: "naver", stations: [1950, 1700, 1800, 1650, 1900, 1750, 1850].map((p, i) => st(`s${i}`, p, 500 + i * 1000, "diesel")) }],
      fuel: "diesel",
      partial: false,
      fetchedAt: "2026-11-26T06:30:00Z",
    };
    const stationsFetcher = vi.fn<StationsFetcher>(async () => many);
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [...naver, tmap0], errors: [] })}
        stationsFetcher={stationsFetcher}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    fireEvent.click(await screen.findByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    // 최저가가 먼저, 기본 선택 (탭 이름에 TOP5 없음)
    const radios = screen.getAllByRole("radio").filter((r) => /^최저가$|^전체$/.test(r.textContent!));
    expect(radios.map((r) => r.textContent)).toEqual(["최저가", "전체"]);
    expect(screen.getByText("경로마다 가장 싼 5곳만 보여줘요")).toBeTruthy();
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls)).toHaveLength(5));
    expect(stationMarkerIds(adapter.addMarker.mock.calls)).not.toContain("station:s0");
    const names = within(screen.getByRole("list"))
      .getAllByRole("button")
      .map((b) => b.textContent!.match(/s\d 주유소/)![0]);
    expect(names).toEqual(["s3 주유소", "s1 주유소", "s5 주유소", "s2 주유소", "s6 주유소"]);
    expect(screen.queryByRole("button", { name: /곳 펼치기/ })).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "전체" }));
    await waitFor(() => expect(stationMarkerIds(adapter.addMarker.mock.calls)).toHaveLength(7));
    expect(stationsFetcher).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("경로마다 가장 싼 5곳만 보여줘요")).toBeNull();
    // 목록은 처음 5곳, 나머지는 펼치기
    expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: /나머지 2곳 펼치기/ }));
    expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(7);
    fireEvent.click(screen.getByRole("button", { name: /^접기/ }));
    expect(within(screen.getByRole("list")).getAllByRole("button")).toHaveLength(5);
  });

  it("한도 초과 등 에러를 보여준다", async () => {
    const { create } = mockAdapter();
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [...naver, tmap0], errors: [] })}
        stationsFetcher={async () => {
          throw new Error("오늘 주유소 조회 한도가 다 찼어요.");
        }}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    fireEvent.click(await screen.findByRole("button", { name: "주유소 보기" }));
    expect((await screen.findByRole("alert")).textContent).toContain("한도가 다 찼어요");
  });
});

describe("StationSheet", () => {
  it("가는 길 최저가를 경로별로 맨 위에 보여준다", () => {
    const res = response("gasoline");
    const onSelect = vi.fn();
    render(<StationSheet routes={res.routes} fuel="gasoline" cheapest={{ naver: ["나"], tmap: ["나"] }} selectedId={null} onSelect={onSelect} />);
    const box = screen.getByLabelText("가는 길 최저가");
    expect(box.textContent).toContain("가는 길 최저가 (휘발유)");
    expect(within(box).getAllByRole("button")).toHaveLength(2);
    fireEvent.click(within(box).getAllByRole("button")[0]);
    expect(onSelect).toHaveBeenCalledWith("나");
  });

  it("경로 탭, 가격순 / 가까운 순 정렬", () => {
    const res = response("gasoline");
    render(<StationSheet routes={res.routes} fuel="gasoline" cheapest={{ naver: ["나"] }} selectedId={null} onSelect={() => {}} />);
    const names = () => within(screen.getByRole("list")).getAllByRole("button").map((b) => b.textContent!.slice(0, 5));
    expect(names()).toEqual(["나 주유소", "가 주유소"]);
    fireEvent.click(screen.getByRole("button", { name: "가까운 순" }));
    expect(names()).toEqual(["가 주유소", "나 주유소"]);
    fireEvent.click(screen.getByRole("tab", { name: /TMAP/ }));
    expect(names()).toEqual(["다 주유소", "나 주유소"]);
  });
});

describe("전국 평균가", () => {
  const avgRes = { date: "2026-11-26", fetchedAt: "2026-11-26T07:00:00Z", prices: { diesel: { price: 1841.02, diff: 0.03 }, gasoline: { price: 1853.76, diff: -0.15 }, lpg: { price: 1178.08, diff: 0 } } };

  async function search(avgFetcher: (s: AbortSignal) => Promise<typeof avgRes>) {
    const { create } = mockAdapter();
    const stationsFetcher = vi.fn<StationsFetcher>(async (body) => response(body.fuel as "gasoline" | "diesel"));
    render(
      <RouteCompareApp
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [...naver, tmap0], errors: [] })}
        stationsFetcher={stationsFetcher}
        avgFetcher={avgFetcher}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await screen.findByRole("button", { name: /TMAP 경로/ });
    return stationsFetcher;
  }

  it("주유소 보기를 누르지 않아도 경유·휘발유 전국 평균가를 함께 보여 준다", async () => {
    const stationsFetcher = await search(async () => avgRes);
    const bar = await screen.findByLabelText("전국 평균 유가");
    expect(bar.textContent).toMatch(/전국 평균11\/26.*경유 1,841원▲0\.03.*휘발유 1,854원▼0\.15/);
    expect(bar.textContent).not.toMatch(/LPG/);
    expect(stationsFetcher).not.toHaveBeenCalled();
  });

  it("LPG를 고르면 평균가에 LPG 줄이 더해지고 평균가 API는 다시 부르지 않는다", async () => {
    const avgFetcher = vi.fn(async () => avgRes);
    const stationsFetcher = await search(avgFetcher);
    await screen.findByLabelText("전국 평균 유가");
    // 유종 버튼은 주유소 보기를 눌러야 나온다
    expect(screen.queryByRole("radio", { name: "휘발유" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    expect(screen.getByLabelText("전국 평균 유가").textContent).toMatch(/휘발유 1,854원▼0\.15/);
    fireEvent.click(screen.getByRole("radio", { name: "LPG" }));
    expect(screen.getByLabelText("전국 평균 유가").textContent).toMatch(/경유 1,841원.*휘발유 1,854원.*LPG 1,178원/);
    expect(avgFetcher).toHaveBeenCalledTimes(1);
    expect(stationsFetcher.mock.calls.map((c) => c[0].fuel)).toEqual(["diesel", "gasoline", "lpg"]);
  });

  it("평균가를 못 불러오면 가격 자리에 오피넷 연결 실패를 띄우고 주유소 보기는 숨긴다 (경로는 그대로)", async () => {
    const stationsFetcher = await search(async () => {
      throw new Error("평균가를 불러오지 못했어요. (502)");
    });
    expect(await screen.findByText(/오늘 가격: 오피넷 연결 실패/)).toBeDefined();
    expect(screen.queryByLabelText("전국 평균 유가")).toBeNull();
    expect(screen.queryByRole("button", { name: "주유소 보기" })).toBeNull();
    expect(screen.getByRole("button", { name: /TMAP 경로/ })).toBeDefined();
    expect(stationsFetcher).not.toHaveBeenCalled();
  });

  it("주유소 조회가 오피넷 연결 실패로 끝나면 같은 문구로 바꾸고 주유소 보기를 숨긴다", async () => {
    const { create } = mockAdapter();
    const stationsFetcher = vi.fn<StationsFetcher>(async () => {
      throw new Error("오피넷 연결 실패: 주유소 정보를 받지 못했어요.");
    });
    render(
      <RouteCompareApp
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [...naver, tmap0], errors: [] })}
        stationsFetcher={stationsFetcher}
        avgFetcher={async () => avgRes}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    fireEvent.click(await screen.findByRole("button", { name: "주유소 보기" }));
    expect(await screen.findByText(/오늘 가격: 오피넷 연결 실패/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /주유소/ })).toBeNull();
  });
});
