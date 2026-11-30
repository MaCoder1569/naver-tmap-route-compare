// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { StrictMode } from "react";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompareBar from "@/components/route/CompareBar";
import MapView, { routeStyle, trafficStyles } from "@/components/map/MapView";
import RouteCompareApp from "@/components/RouteCompareApp";
import { ROUTE_LINE, TRAFFIC } from "@/lib/shared/config";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { RoutesResponse } from "@/lib/route/routeService";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import type { Place, RouteResult } from "@/lib/shared/types";
import { mockAdapter } from "../helpers/mockAdapter";

/** 혼잡도 덧칠(traffic:*)을 뺀 경로 선 호출만 */
const routeCalls = (adapter: ReturnType<typeof mockAdapter>["adapter"]) =>
  adapter.drawRoute.mock.calls.filter((c) => String(c[0]).startsWith("route:"));

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naverAll = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
const naver = naverAll.find((r) => r.option === "recommend")!;
const tmap = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");

const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

describe("CompareBar", () => {
  const withDur = (r: RouteResult, min: number) => ({ ...r, durationSec: min * 60 });

  it("더 빠른 쪽에 N분 빠름 배지", () => {
    render(
      <CompareBar
        entries={[{ provider: "naver", result: withDur(naver, 32) }, { provider: "tmap", result: withDur(tmap, 29) }]}
        highlight={null}
        onHighlight={() => {}}
      />,
    );
    expect(screen.getByText("3분 빠름")).toBeDefined();
    expect(screen.getByRole("button", { name: /TMAP 경로 29분/ }).textContent).toContain("3분 빠름");
  });

  it("카드를 누르면 그 경로 강조, 다시 누르면 해제", () => {
    const onHighlight = vi.fn();
    const { rerender } = render(
      <CompareBar entries={[{ provider: "naver", result: naver }, { provider: "tmap", result: tmap }]} highlight={null} onHighlight={onHighlight} />,
    );
    fireEvent.click(screen.getByRole("button", { name: /네이버 경로/ }));
    expect(onHighlight).toHaveBeenLastCalledWith("naver");
    rerender(
      <CompareBar entries={[{ provider: "naver", result: naver }, { provider: "tmap", result: tmap }]} highlight="naver" onHighlight={onHighlight} />,
    );
    expect(screen.getByRole("button", { name: /네이버 경로/ }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /네이버 경로/ }));
    expect(onHighlight).toHaveBeenLastCalledWith(null);
  });

  it("한쪽만 실패하면 된 쪽 카드만 두고 실패는 한 줄로, 배지는 없다", () => {
    render(
      <CompareBar
        entries={[{ provider: "naver", result: naver }, { provider: "tmap", error: "5초 안에 응답이 없습니다." }]}
        highlight={null}
        onHighlight={() => {}}
      />,
    );
    expect(screen.getByRole("status").textContent).toContain("TMAP 경로를 불러오지 못했어요 (5초 안에 응답이 없습니다.)");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText(/빠름/)).toBeNull();
  });

  it("둘 다 실패하면 실패 카드로 안내", () => {
    render(
      <CompareBar
        entries={[{ provider: "naver", error: "네이버 401" }, { provider: "tmap", error: "TMAP 403" }]}
        highlight={null}
        onHighlight={() => {}}
      />,
    );
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join()).toMatch(/네이버 401.*TMAP 403/);
  });
});

describe("MapView", () => {
  it("경로 2개를 그리고 출발·도착 마커를 단다 (시간 말풍선은 없음)", async () => {
    const { adapter, create } = mockAdapter();
    render(<MapView routes={[naver, tmap]} highlight={null} origin={[126.97, 37.55]} destination={[127.02, 37.49]} createAdapter={create} />);
    await waitFor(() => expect(routeCalls(adapter)).toHaveLength(2));
    expect(routeCalls(adapter).map((c) => c[0])).toEqual(["route:naver", "route:tmap"]);
    const markerIds = adapter.addMarker.mock.calls.map((c) => c[0]);
    expect(markerIds).toEqual(expect.arrayContaining(["pin:origin", "pin:destination"]));
    expect(markerIds.some((id) => String(id).startsWith("label:"))).toBe(false);
    expect(adapter.fitBounds).toHaveBeenCalledTimes(1);
  });

  it("강조가 바뀌면 다시 그리지만 화면 맞춤은 하지 않는다", async () => {
    const { adapter, create } = mockAdapter();
    const props = { routes: [naver, tmap], origin: [126.97, 37.55] as [number, number], destination: [127.02, 37.49] as [number, number], createAdapter: create };
    const { rerender } = render(<MapView {...props} highlight={null} />);
    await waitFor(() => expect(routeCalls(adapter)).toHaveLength(2));
    rerender(<MapView {...props} highlight="tmap" />);
    expect(routeCalls(adapter)).toHaveLength(4);
    expect(routeCalls(adapter)[3][2]).toMatchObject({ zIndex: 50, opacity: ROUTE_LINE.opacity });
    expect(routeCalls(adapter)[2][2]).toMatchObject({ opacity: ROUTE_LINE.dimOpacity });
    expect(adapter.fitBounds).toHaveBeenCalledTimes(1);
  });

  it("두 경로 모두 처음부터 서행·정체를 덧칠하고, 네이버가 있으면 '네이버지도 혼잡도는 정확하지 않음' 안내를 띄운다", async () => {
    const { adapter, create } = mockAdapter();
    // 공통 모델(RouteResult) 수준의 혼잡 구간 — TMAP 픽스처에는 아직 traffic 이 없다
    const tmapJam: RouteResult = { ...tmap, traffic: [{ from: 0, to: 5, level: "jam" }, { from: 5, to: 9, level: "smooth" }] };
    const props = { routes: [naver, tmapJam], origin: [126.97, 37.55] as [number, number], destination: [127.02, 37.49] as [number, number], createAdapter: create };
    const { rerender } = render(<MapView {...props} highlight={null} />);
    const callsOf = (p: string) => adapter.drawRoute.mock.calls.filter((c) => String(c[0]).startsWith(`traffic:${p}:`));
    await waitFor(() => expect(callsOf("tmap")).toHaveLength(1));
    const naverSlowJam = naver.traffic!.filter((t) => t.level !== "smooth");
    expect(naverSlowJam.length).toBeGreaterThan(0);
    expect(callsOf("naver")).toHaveLength(naverSlowJam.length);
    const [, path, style] = callsOf("tmap")[0];
    expect(path).toEqual(tmapJam.path.slice(0, 6));
    expect(style).toMatchObject({ color: TRAFFIC.colors.jam, zIndex: ROUTE_LINE.tmap.zIndex + 1, offsetPx: ROUTE_LINE.tmap.offsetPx });
    expect(screen.getByTestId("traffic-note").textContent).toBe("네이버지도 혼잡도는 정확하지 않음");

    rerender(<MapView {...props} highlight="naver" />);
    expect(adapter.removeRoute).toHaveBeenCalledWith("traffic:tmap:0");

    rerender(<MapView {...props} routes={[tmapJam]} highlight={null} />);
    expect(screen.queryByTestId("traffic-note")).toBeNull();
  });

  it("빠진 경로는 지운다", async () => {
    const { adapter, create } = mockAdapter();
    const props = { origin: [126.97, 37.55] as [number, number], destination: [127.02, 37.49] as [number, number], createAdapter: create, highlight: null };
    const { rerender } = render(<MapView {...props} routes={[naver, tmap]} />);
    await waitFor(() => expect(routeCalls(adapter)).toHaveLength(2));
    rerender(<MapView {...props} routes={[tmap]} />);
    expect(adapter.removeRoute).toHaveBeenCalledWith("route:naver");
  });

  it("지도를 만든 뒤 인증이 실패하면 간이 지도로 바꿔 경로를 다시 그리고 안내한다", async () => {
    const { adapter, create } = mockAdapter();
    let fail: ((notice: string) => void) | undefined;
    const createWithFail = async (el: HTMLElement) => ({
      ...(await create(el)),
      onFail: (cb: (notice: string) => void) => {
        fail = cb;
        return () => {};
      },
    });
    render(<MapView routes={[naver, tmap]} highlight={null} origin={[126.97, 37.55]} destination={[127.02, 37.49]} createAdapter={createWithFail} />);
    await waitFor(() => expect(routeCalls(adapter)).toHaveLength(2));
    await act(async () => fail!("인증 실패 간이 지도로 보여드려요."));
    await waitFor(() => expect(screen.getByText("인증 실패 간이 지도로 보여드려요.")).toBeDefined());
    expect(adapter.destroy).toHaveBeenCalled();
    const map = screen.getByTestId("map");
    // 경로 2개 + 네이버 서행·정체 덧칠 (TMAP 픽스처에는 혼잡도가 없다)
    const naverSlowJam = naver.traffic!.filter((t) => t.level !== "smooth").length;
    await waitFor(() => expect(map.querySelectorAll("polyline").length).toBe(2 + naverSlowJam));
  });

  it("두 번 마운트돼도(StrictMode) 먼저 만든 지도를 치울 때 새 지도를 지우지 않는다", async () => {
    let made = 0;
    const create = async (el: HTMLElement) => {
      await Promise.resolve();
      const mine = document.createElement("i");
      mine.dataset.n = String(++made);
      el.appendChild(mine);
      const { adapter } = mockAdapter();
      // 네이버 지도처럼 치울 때 받은 칸을 비운다
      adapter.destroy.mockImplementation(() => el.replaceChildren());
      return { adapter };
    };
    render(
      <StrictMode>
        <MapView routes={[naver, tmap]} highlight={null} origin={[126.97, 37.55]} destination={[127.02, 37.49]} createAdapter={create} />
      </StrictMode>,
    );
    await waitFor(() => expect(made).toBe(2));
    await waitFor(() => expect(screen.getByTestId("map").querySelectorAll("i").length).toBe(1));
  });

  it("두 경로를 함께 보이면 네이버는 왼쪽, TMAP 은 오른쪽으로 옮겨 나란히 그린다", () => {
    const n = routeStyle("naver", null, true);
    const t = routeStyle("tmap", null, true);
    expect(n.offsetPx).toBeLessThan(0);
    expect(t.offsetPx).toBeGreaterThan(0);
    // 두 선이 거의 맞닿게 (겹침 1px 이하)
    expect(t.offsetPx! - n.offsetPx!).toBeGreaterThanOrEqual((n.width + t.width) / 2 - 1);
    expect(routeStyle("naver", null).offsetPx).toBeUndefined();
  });

  it("혼잡도 덧칠도 경로와 같은 쪽으로 옮긴다", () => {
    const base = routeStyle("tmap", null, true);
    const [first] = trafficStyles({ ...tmap, traffic: [{ from: 0, to: 3, level: "slow" }] }, base);
    expect(first.style.offsetPx).toBe(base.offsetPx);
  });
});

describe("RouteCompareApp", () => {
  async function pick(label: string, place: Place) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: place.name } });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(place.name) }));
  }

  it("비교하기 → /api/routes 결과를 카드와 지도에 보여준다", async () => {
    const { adapter, create } = mockAdapter();
    let resolve!: (r: RoutesResponse) => void;
    const routesFetcher = vi.fn<RoutesFetcher>(() => new Promise<RoutesResponse>((r) => (resolve = r)));
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={routesFetcher}
        createAdapter={create}
      />,
    );
    await pick("출발지", seoul);
    await pick("도착지", gangnam);
    fireEvent.click(screen.getByRole("button", { name: "검색" }));

    expect(routesFetcher).toHaveBeenCalledTimes(1);
    expect(routesFetcher.mock.calls[0][0]).toEqual({ origin: { lng: 126.9707, lat: 37.5547 }, destination: { lng: 127.028, lat: 37.498 } });
    expect(document.querySelectorAll('div[aria-busy="true"]')).toHaveLength(2);

    await act(async () => resolve({ results: [...naverAll, tmap], errors: [] }));
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
    expect(screen.getByRole("button", { name: /TMAP 경로/ })).toBeDefined();
    await waitFor(() => expect(routeCalls(adapter)).toHaveLength(2));
  });

  it("한쪽 공급사 실패 시 다른 쪽은 보이고 실패는 한 줄 안내", async () => {
    const { create } = mockAdapter();
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [naver], errors: [{ provider: "tmap", options: ["recommend"], message: "TMAP 403" }] })}
        createAdapter={create}
      />,
    );
    await pick("출발지", seoul);
    await pick("도착지", gangnam);
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect((await screen.findByRole("status")).textContent).toContain("TMAP 403");
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
    expect(screen.queryByRole("button", { name: /TMAP 열기/ })).toBeNull();
  });

  it("검색을 누르기 전까지는 순서·입력·추가를 바꿔도 결과가 남는다", async () => {
    const { create } = mockAdapter();
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [naver, tmap], errors: [] })}
        createAdapter={create}
      />,
    );
    await pick("출발지", seoul);
    await pick("도착지", gangnam);
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await screen.findByRole("button", { name: /네이버 경로/ });
    fireEvent.click(screen.getByRole("button", { name: "출발지와 도착지 바꾸기" }));
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
    fireEvent.keyDown(screen.getByRole("button", { name: "출발지 순서 바꾸기" }), { key: "ArrowDown" });
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
    // 글자를 지우면(검색 목록 없음) 결과가 그대로 보인다
    fireEvent.change(screen.getByLabelText("출발지"), { target: { value: "" } });
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
    // 장소를 새로 고르면 결과가 다시 보이고, 검색을 눌러야 바뀐다
    await pick("출발지", seoul);
    expect(screen.getByRole("button", { name: /네이버 경로/ })).toBeDefined();
  });
});
