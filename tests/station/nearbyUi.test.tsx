// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RouteCompareApp from "@/components/RouteCompareApp";
import type { Locate } from "@/components/route/RouteForm";
import type { NearbyResponse } from "@/lib/station/nearbyService";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { Place } from "@/lib/shared/types";
import type { NearbyFetcher } from "@/lib/station/useNearbyStations";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import type { StationsFetcher } from "@/lib/station/useStations";
import { mockAdapter } from "../helpers/mockAdapter";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
const tmap0 = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");
const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

function nearbyResponse(center: [number, number], fuel: NearbyResponse["fuel"]): NearbyResponse {
  return {
    center,
    fuel,
    radiusM: 5000,
    stations: [
      { id: "싼", name: "싼주유소", brand: "자영알뜰", lng: 126.98, lat: 37.55, price: 1700, distM: 1400 },
      { id: "보통", name: "보통주유소", brand: "S-OIL", lng: 126.97, lat: 37.56, price: 1800, distM: 300 },
    ],
    fetchedAt: "2026-11-26T06:30:00Z",
  };
}

async function setup(locate: Locate) {
  const { adapter, create } = mockAdapter();
  const routesFetcher = vi.fn<RoutesFetcher>(async () => ({ results: [...naver, tmap0], errors: [] }));
  const stationsFetcher = vi.fn<StationsFetcher>(async (body) => ({ routes: [{ provider: "naver", stations: [] }], fuel: body.fuel, partial: false, fetchedAt: "x" }));
  const nearbyFetcher = vi.fn<NearbyFetcher>(async (body) => nearbyResponse(body.center, body.fuel));
  render(
    <RouteCompareApp
      avgFetcher={() => new Promise(() => {})}
      placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
      routesFetcher={routesFetcher}
      stationsFetcher={stationsFetcher}
      nearbyFetcher={nearbyFetcher}
      locate={locate}
      createAdapter={create}
    />,
  );
  for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
  }
  fireEvent.click(screen.getByRole("button", { name: "검색" }));
  await screen.findByRole("button", { name: /TMAP 경로/ });
  fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
  await screen.findByRole("button", { name: "주유소 숨기기" });
  return { adapter, nearbyFetcher };
}

describe("주변 주유소", () => {
  it("주변을 누르기 전에는 부르지 않고, 누르면 현재 위치로 1번 부른다. 1등은 최저가 표시", async () => {
    const { adapter, nearbyFetcher } = await setup(async () => ({ lng: 127.0, lat: 37.5 }));
    expect(nearbyFetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "주변" }));
    const sheet = await screen.findByRole("region", { name: "주변 주유소" });
    expect(nearbyFetcher).toHaveBeenCalledTimes(1);
    expect(nearbyFetcher.mock.calls[0][0]).toEqual({ center: [127.0, 37.5], fuel: "diesel" });
    expect(sheet.textContent).toContain("현재 위치 주변 5km");
    const rows = within(sheet).getAllByRole("listitem");
    expect(rows[0].querySelector("button")!.getAttribute("style")).toContain("border-left-color");
    expect(rows[1].querySelector("button")!.getAttribute("style")).toBeNull();
    const html = (id: string) => adapter.addMarker.mock.calls.filter((c) => c[0] === id).at(-1)![2].html as string;
    await waitFor(() => expect(html("nearby:싼")).toContain("4px solid #facc15"));
    expect(html("nearby:싼")).not.toContain("#ef4444");
    expect(html("nearby:보통")).not.toContain("#facc15");
  });

  it("위치를 못 찾으면 출발지 주변으로 하고 알려 준다", async () => {
    const { nearbyFetcher } = await setup(async () => {
      throw new Error("위치 권한이 필요해요.");
    });
    fireEvent.click(screen.getByRole("radio", { name: "주변" }));
    await screen.findByRole("region", { name: "주변 주유소" });
    expect(nearbyFetcher.mock.calls[0][0].center).toEqual([seoul.lng, seoul.lat]);
    expect(screen.getByText(/출발지\(서울역\) 주변으로/)).toBeTruthy();
  });

  it("유종을 바꾸면 같은 위치로 다시 부르고, 받은 유종은 다시 부르지 않는다", async () => {
    const locate = vi.fn<Locate>(async () => ({ lng: 127.0, lat: 37.5 }));
    const { nearbyFetcher } = await setup(locate);
    fireEvent.click(screen.getByRole("radio", { name: "주변" }));
    await screen.findByRole("region", { name: "주변 주유소" });
    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    await waitFor(() => expect(nearbyFetcher).toHaveBeenCalledTimes(2));
    expect(nearbyFetcher.mock.calls[1][0].fuel).toBe("gasoline");
    fireEvent.click(screen.getByRole("radio", { name: "경유" }));
    await screen.findByRole("region", { name: "주변 주유소" });
    expect(nearbyFetcher).toHaveBeenCalledTimes(2);
    expect(locate).toHaveBeenCalledTimes(1);
  });

  it("주변 조회가 실패해도 다른 보기는 그대로", async () => {
    const { nearbyFetcher } = await setup(async () => ({ lng: 127.0, lat: 37.5 }));
    nearbyFetcher.mockRejectedValueOnce(new Error("오늘 주유소 조회 한도가 다 찼어요."));
    fireEvent.click(screen.getByRole("radio", { name: "주변" }));
    expect(await screen.findByText("오늘 주유소 조회 한도가 다 찼어요.")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "최저가" }));
    expect(screen.getByRole("region", { name: "경로별 주유소" })).toBeTruthy();
  });
});

describe("주변 보기와 경로 주유소", () => {
  it("주변 보기에서 유종을 바꾸면 경로 주유소는 부르지 않고, 경로 보기로 돌아갈 때 부른다. 지도도 경로로 되돌린다", async () => {
    const { adapter, create } = mockAdapter();
    const stationsFetcher = vi.fn<StationsFetcher>(async (body) => ({ routes: [{ provider: "naver", stations: [] }], fuel: body.fuel, partial: false, fetchedAt: "x" }));
    const nearbyFetcher = vi.fn<NearbyFetcher>(async (body) => nearbyResponse(body.center, body.fuel));
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={async () => ({ results: [...naver, tmap0], errors: [] })}
        stationsFetcher={stationsFetcher}
        nearbyFetcher={nearbyFetcher}
        locate={async () => ({ lng: 127.0, lat: 37.5 })}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await screen.findByRole("button", { name: /TMAP 경로/ });
    fireEvent.click(screen.getByRole("button", { name: "주유소 보기" }));
    await screen.findByRole("button", { name: "주유소 숨기기" });
    fireEvent.click(screen.getByRole("radio", { name: "주변" }));
    await screen.findByRole("region", { name: "주변 주유소" });
    fireEvent.click(screen.getByRole("radio", { name: "휘발유" }));
    await waitFor(() => expect(nearbyFetcher).toHaveBeenCalledTimes(2));
    expect(stationsFetcher).toHaveBeenCalledTimes(1);
    const fits = adapter.fitBounds.mock.calls.length;
    fireEvent.click(screen.getByRole("radio", { name: "최저가" }));
    await waitFor(() => expect(stationsFetcher).toHaveBeenCalledTimes(2));
    expect(stationsFetcher.mock.calls[1][0].fuel).toBe("gasoline");
    expect(adapter.fitBounds.mock.calls.length).toBeGreaterThan(fits);
  });
});
