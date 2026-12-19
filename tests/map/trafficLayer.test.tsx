// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RouteCompareApp from "@/components/RouteCompareApp";
import { NaverMapAdapter } from "@/components/map/NaverMapAdapter";
import { routeStyle } from "@/components/map/MapView";
import type { RouteStyle } from "@/components/map/MapAdapter";
import type { CreateAdapter } from "@/components/map/MapView";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { Place } from "@/lib/shared/types";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import { mockAdapter } from "../helpers/mockAdapter";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
const tmap0 = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");
const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

/** 서울역→강남역 검색까지 마쳐 지도를 띄운다 */
async function renderApp(create: CreateAdapter, cctvEnabled = true) {
  const routesFetcher = vi.fn<RoutesFetcher>(async () => ({ results: [...naver, tmap0], errors: [] }));
  render(
    <RouteCompareApp
      avgFetcher={() => new Promise(() => {})}
      placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
      routesFetcher={routesFetcher}
      createAdapter={create}
      cctvEnabled={cctvEnabled}
    />,
  );
  for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
  }
  fireEvent.click(screen.getByRole("button", { name: "검색" }));
  await screen.findByRole("button", { name: /TMAP 경로/ });
}

describe("실시간 교통 버튼 (화면)", () => {
  it("CCTV 를 꺼 두면 신호등이 빈자리 없이 맨 오른쪽에 붙는다 (2026-12-19)", async () => {
    const { adapter } = mockAdapter();
    const setTrafficLayer = vi.fn(() => true);
    await renderApp(async () => ({ adapter: { ...adapter, setTrafficLayer } }), false);
    const btn = await screen.findByRole("button", { name: "실시간 교통 보기" }, { timeout: 5000 });
    expect(screen.queryByRole("button", { name: /CCTV/ })).toBeNull();
    expect(btn.className).toContain("right-2");
    expect(btn.className).not.toContain("right-12");
    fireEvent.click(btn);
    const translucent = await screen.findByRole("button", { name: "반투명" });
    expect(translucent.parentElement?.className).toContain("right-2");
  });

  it("기본은 꺼짐, 누르면 켜고 다시 누르면 끈다", async () => {
    const { adapter } = mockAdapter();
    const setTrafficLayer = vi.fn(() => true);
    await renderApp(async () => ({ adapter: { ...adapter, setTrafficLayer } }));
    const btn = await screen.findByRole("button", { name: "실시간 교통 보기" }, { timeout: 5000 });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(setTrafficLayer).not.toHaveBeenCalledWith(true);
    fireEvent.click(btn);
    await waitFor(() => expect(setTrafficLayer).toHaveBeenLastCalledWith(true));
    fireEvent.click(screen.getByRole("button", { name: "실시간 교통 끄기" }));
    await waitFor(() => expect(setTrafficLayer).toHaveBeenLastCalledWith(false));
  });

  it("레이어를 못 켜면 버튼만 다시 꺼지고 한 줄 안내, 지도는 그대로", async () => {
    const { adapter } = mockAdapter();
    const setTrafficLayer = vi.fn((on: boolean) => !on);
    await renderApp(async () => ({ adapter: { ...adapter, setTrafficLayer } }));
    fireEvent.click(await screen.findByRole("button", { name: "실시간 교통 보기" }, { timeout: 5000 }));
    expect(await screen.findByText("실시간 교통을 표시하지 못했어요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "실시간 교통 보기" }).getAttribute("aria-pressed")).toBe("false");
    expect(adapter.destroy).not.toHaveBeenCalled();
  });

  it("실시간 교통을 지원하지 않는 지도(간이 지도)에서는 버튼이 없다", async () => {
    const { create } = mockAdapter();
    await renderApp(create);
    await screen.findByRole("button", { name: "CCTV 보기" });
    expect(screen.queryByRole("button", { name: /실시간 교통/ })).toBeNull();
  });
});

/* eslint-disable @typescript-eslint/no-explicit-any */
function fakeMaps(trafficCtor?: any) {
  const map = { getZoom: () => 12, destroy: vi.fn() };
  return {
    maps: {
      Map: vi.fn(function () {
        return map;
      }),
      LatLng: vi.fn(),
      Position: { BOTTOM_LEFT: 1 },
      Event: { addListener: vi.fn(() => ({})), removeListener: vi.fn() },
      ...(trafficCtor ? { TrafficLayer: trafficCtor } : {}),
    } as any,
    map,
  };
}

describe("NaverMapAdapter.setTrafficLayer", () => {
  it("켜면 TrafficLayer(5분 새로고침)를 지도에 올리고, 끄면 내린다", () => {
    const layer = { setMap: vi.fn(), endAutoRefresh: vi.fn() };
    const Ctor = vi.fn(function () {
      return layer;
    });
    const { maps, map } = fakeMaps(Ctor);
    const a = new NaverMapAdapter(maps, document.createElement("div"));
    expect(a.setTrafficLayer(true)).toBe(true);
    expect(Ctor).toHaveBeenCalledWith({ interval: 300_000 });
    expect(layer.setMap).toHaveBeenLastCalledWith(map);
    expect(a.setTrafficLayer(false)).toBe(true);
    expect(layer.setMap).toHaveBeenLastCalledWith(null);
    expect(layer.endAutoRefresh).toHaveBeenCalled();
  });

  it("SDK에 TrafficLayer 가 없거나 만들다 오류가 나면 false, 지도는 계속 쓴다", () => {
    const { maps } = fakeMaps();
    const a = new NaverMapAdapter(maps, document.createElement("div"));
    expect(a.setTrafficLayer(true)).toBe(false);
    const throwing = fakeMaps(
      vi.fn(function () {
        throw new Error("GL 미지원");
      }),
    );
    const b = new NaverMapAdapter(throwing.maps, document.createElement("div"));
    expect(b.setTrafficLayer(true)).toBe(false);
    expect(b.getZoom()).toBe(12);
  });
});

describe("실시간 교통을 켜면 경로 선", () => {
  it("혼잡도 덧칠·안내는 빼고 기본은 옆으로, '반투명' 버튼으로 켜고 끈다, 다시 켜면 마지막 설정 그대로", async () => {
    const { adapter } = mockAdapter();
    const setTrafficLayer = vi.fn(() => true);
    await renderApp(async () => ({ adapter: { ...adapter, setTrafficLayer } }));
    const last = (id = "route:naver") => {
      const calls = adapter.drawRoute.mock.calls.filter((c) => c[0] === id);
      return calls[calls.length - 1]?.[2] as RouteStyle | undefined;
    };
    // 지도(어댑터)는 비동기로 준비되므로 버튼과 첫 그리기를 기다린다 (전체 실행 때 느려질 수 있음)
    const btn = await screen.findByRole("button", { name: "실시간 교통 보기" }, { timeout: 5000 });
    await waitFor(() => expect(last()).toEqual(routeStyle("naver", null, true)), { timeout: 5000 });
    expect(screen.queryByTestId("traffic-note")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "반투명" })).toBeNull();

    fireEvent.click(btn);
    await waitFor(() => expect(last()).toEqual(routeStyle("naver", null, true, "beside")), { timeout: 5000 });
    expect(last("route:tmap")).toEqual(routeStyle("tmap", null, true, "beside"));
    expect(adapter.removeRoute.mock.calls.some((c) => String(c[0]).startsWith("traffic:"))).toBe(true);
    expect(screen.queryByTestId("traffic-note")).toBeNull();
    const trans = screen.getByRole("button", { name: "반투명" });
    expect(trans.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(trans);
    await waitFor(() => expect(last()).toEqual(routeStyle("naver", null, true, "translucent")), { timeout: 5000 });
    expect(screen.getByRole("button", { name: "반투명" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "반투명" }));
    await waitFor(() => expect(last()).toEqual(routeStyle("naver", null, true, "beside")), { timeout: 5000 });
    fireEvent.click(screen.getByRole("button", { name: "반투명" }));

    fireEvent.click(screen.getByRole("button", { name: "실시간 교통 끄기" }));
    await waitFor(() => expect(last()).toEqual(routeStyle("naver", null, true)), { timeout: 5000 });
    expect(screen.queryByRole("button", { name: "반투명" })).toBeNull();
    // 다시 켜면 마지막 설정(반투명) 그대로
    fireEvent.click(screen.getByRole("button", { name: "실시간 교통 보기" }));
    await waitFor(() => expect(last()).toEqual(routeStyle("naver", null, true, "translucent")), { timeout: 5000 });
    expect(screen.getByRole("button", { name: "반투명" }).getAttribute("aria-pressed")).toBe("true");
  }, 20_000);
});

describe("실시간 교통을 켰을 때 경로 선 방식", () => {
  it("translucent: 굵기·색·간격 그대로 반투명", () => {
    expect(routeStyle("naver", null, true, "translucent")).toMatchObject({ width: 5, color: "#03c75a", opacity: 0.35, offsetPx: -3 });
    expect(routeStyle("tmap", "naver", true, "translucent")).toMatchObject({ width: 5, color: "#2563eb", opacity: 0.15, offsetPx: 3 });
  });

  it("beside: 원래 색·굵기, 도로 바깥 옆으로 (경로가 하나여도)", () => {
    expect(routeStyle("naver", null, true, "beside")).toMatchObject({ width: 5, color: "#03c75a", opacity: 0.9, offsetPx: -8 });
    expect(routeStyle("tmap", null, false, "beside")).toMatchObject({ width: 5, color: "#2563eb", offsetPx: 8 });
  });
});
