// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OpenApp } from "@/components/route/AppLinks";
import RouteCompareApp from "@/components/RouteCompareApp";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { Place } from "@/lib/shared/types";
import { mockAdapter } from "../helpers/mockAdapter";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
const tmap = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");
const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

async function setup(useCurrent = false) {
  const { adapter, create } = mockAdapter();
  const openApp = vi.fn<OpenApp>();
  render(
    <RouteCompareApp
      avgFetcher={() => new Promise(() => {})}
      placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
      routesFetcher={async () => ({ results: [...naver, tmap], errors: [] })}
      stationsFetcher={async () => ({
        fuel: "gasoline",
        partial: false,
        fetchedAt: "2026-11-25T06:30:00Z",
        routes: [{ provider: "tmap", stations: [{ id: "x", name: "동자동주유소", brand: "SK에너지", lng: 126.972, lat: 37.55, prices: { gasoline: 1800 }, distFromRouteM: 10, distAlongRouteM: 800 }] }],
      })}
      locate={async () => ({ lng: 126.97, lat: 37.55 })}
      reverse={async () => null}
      createAdapter={create}
      openApp={openApp}
    />,
  );
  if (useCurrent) {
    fireEvent.click(screen.getByRole("button", { name: "현재 위치" }));
    await waitFor(() => expect((screen.getByRole("textbox", { name: "출발지" }) as HTMLInputElement).value).toBe("현재 위치"));
  } else {
    fireEvent.change(screen.getByRole("textbox", { name: "출발지" }), { target: { value: "서울역" } });
    fireEvent.click(await screen.findByRole("button", { name: /서울역/ }));
  }
  fireEvent.change(screen.getByRole("textbox", { name: "도착지" }), { target: { value: "강남역" } });
  fireEvent.click(await screen.findByRole("button", { name: /강남역/ }));
  fireEvent.click(screen.getByRole("button", { name: "검색" }));
  await screen.findByRole("button", { name: /TMAP 경로/ });
  return { adapter, openApp };
}

describe("앱 연결", () => {
  it("카드 아래 두 앱 버튼이 출발·도착으로 연다", async () => {
    const { openApp } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "TMAP 열기" }));
    expect(openApp).toHaveBeenCalledWith("tmap", {
      start: { name: "서울역", lng: 126.9707, lat: 37.5547 },
      destination: { name: "강남역", lng: 127.028, lat: 37.498 },
    });
    fireEvent.click(screen.getByRole("button", { name: "네이버지도 열기" }));
    expect(openApp.mock.calls[1][0]).toBe("naver");
  });

  it("출발이 현재 위치면 출발지를 비워 앱이 현재 위치를 쓰게 한다", async () => {
    const { openApp } = await setup(true);
    fireEvent.click(screen.getByRole("button", { name: "네이버지도 열기" }));
    expect(openApp.mock.calls[0][1].start).toBeUndefined();
  });

  it("두 경로가 보이면 두 앱 버튼", async () => {
    await setup();
    expect(screen.getAllByRole("button", { name: / 열기$/ })).toHaveLength(2);
  });

  it("주유소 팝업에서 앱 연결 (경유지), 오피넷 기준·조회 시각 문구 없음", async () => {
    const { adapter, openApp } = await setup();
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await waitFor(() => expect(adapter.addMarker.mock.calls.some((c) => c[0] === "station:x")).toBe(true));
    act(() => adapter.addMarker.mock.calls.find((c) => c[0] === "station:x")![2].onClick!());
    await waitFor(() => expect(adapter.openPopup).toHaveBeenCalled());
    const el = adapter.openPopup.mock.calls.at(-1)![1] as HTMLElement;
    expect(within(el).getByRole("button", { name: "네이버지도 열기" })).toBeTruthy();
    expect(within(el).queryByText(/오피넷 기준/)).toBeNull();
    expect(within(el).queryByText(/휴대폰에서 열려요/)).toBeNull();
    const btn = await waitFor(() => within(el).getByRole("button", { name: "TMAP 열기" }));
    fireEvent.click(btn);
    expect(openApp.mock.calls.at(-1)![1].via).toEqual({ name: "동자동 주유소", lng: 126.972, lat: 37.55 });
  });
});
