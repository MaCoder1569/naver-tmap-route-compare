// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RouteCompareApp from "@/components/RouteCompareApp";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { CctvResponse } from "@/lib/cctv/cctvService";
import type { CctvFetcher } from "@/lib/cctv/useCctvs";
import type { Cctv, Place } from "@/lib/shared/types";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import { mockAdapter } from "../helpers/mockAdapter";
import { congestedCctvIds, visibleCctvs } from "@/lib/cctv/cctvView";

afterEach(cleanup);

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const naver = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
const tmap0 = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");

const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };

// 화면 테스트용 공통 모델 값 (서버 응답 정규화 뒤 모양. ITS 원본 응답이 아니다)
// 서로 떨어진 곳에 둔다 (가까우면 지도에서 하나만 띄운다, visibleCctvs)
const cam = (id: string, along: number): Cctv => ({
  id,
  name: `${id} CCTV`,
  position: naver[0].path[Math.floor((naver[0].path.length - 1) * (along / 8000))],
  roadType: "its",
  streamUrl: `https://example.invalid/${id}.m3u8`,
  format: "HLS",
  providers: ["naver"],
  distAlongRouteM: along,
});
const ok: CctvResponse = { cctvs: [cam("한강대교", 1200), cam("반포", 4500), cam("서초", 7000)], partial: false, fetchedAt: "2026-12-08T00:00:00Z" };

async function setup(cctvFetcher: CctvFetcher) {
  const { adapter, create } = mockAdapter();
  const routesFetcher = vi.fn<RoutesFetcher>(async () => ({ results: [...naver, tmap0], errors: [] }));
  render(
    <RouteCompareApp
      avgFetcher={() => new Promise(() => {})}
      placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
      routesFetcher={routesFetcher}
      cctvFetcher={cctvFetcher}
      createAdapter={create}
      cctvEnabled
    />,
  );
  for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
    fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
  }
  fireEvent.click(screen.getByRole("button", { name: "검색" }));
  await screen.findByRole("button", { name: /TMAP 경로/ });
  return { adapter };
}

const cctvMarkers = <T extends unknown[]>(calls: T[]) => calls.filter((c) => String(c[0]).startsWith("cctv:"));

describe("경로 CCTV", () => {
  it("지도 오른쪽 위 버튼을 켜기 전에는 부르지 않고, 켜면 보이는 경로로 불러 아이콘을 올린다", async () => {
    const fetcher = vi.fn<CctvFetcher>(async () => ok);
    const { adapter } = await setup(fetcher);
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "CCTV 보기" }));
    await waitFor(() => expect(cctvMarkers(adapter.addMarker.mock.calls)).toHaveLength(3));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][0].routes.map((r) => r.provider)).toEqual(["naver", "tmap"]);
    expect(screen.getByRole("button", { name: "CCTV 끄기" }).getAttribute("aria-pressed")).toBe("true");

    // 끄면 아이콘을 지우고, 다시 켜면 받아 둔 결과를 쓴다
    fireEvent.click(screen.getByRole("button", { name: "CCTV 끄기" }));
    await waitFor(() => expect(adapter.removeMarker).toHaveBeenCalledWith("cctv:반포"));
    fireEvent.click(screen.getByRole("button", { name: "CCTV 보기" }));
    await screen.findByRole("button", { name: "CCTV 끄기" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("아이콘을 누르면 아래 시트에 영상·안내, 이전·다음으로 넘긴다", async () => {
    const { adapter } = await setup(async () => ok);
    fireEvent.click(screen.getByRole("button", { name: "CCTV 보기" }));
    await waitFor(() => expect(cctvMarkers(adapter.addMarker.mock.calls).length).toBeGreaterThanOrEqual(3));
    const onClick = cctvMarkers(adapter.addMarker.mock.calls).find((c) => c[0] === "cctv:반포")![2].onClick as () => void;
    act(() => onClick());
    const sheet = await screen.findByRole("dialog", { name: "CCTV 영상" });
    expect(sheet.textContent).toContain("반포 CCTV");
    expect(sheet.textContent).toContain("2 / 3");
    expect(sheet.textContent).toContain("실시간이 아니며");
    expect(sheet.textContent).toContain("국가교통정보센터");
    expect(adapter.panTo).toHaveBeenCalledWith(ok.cctvs[1].position);
    fireEvent.click(screen.getByRole("button", { name: "다음 ▶" }));
    expect(screen.getByRole("dialog").textContent).toContain("서초 CCTV");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "다음 ▶" }).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "CCTV 닫기" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("일부 구간만 불러왔으면 없다고 단정하지 않고 다시 부를 수 있다", async () => {
    const fetcher = vi
      .fn<CctvFetcher>()
      .mockResolvedValueOnce({ ...ok, cctvs: [], partial: true })
      .mockResolvedValueOnce({ ...ok, partial: false });
    const { adapter } = await setup(fetcher);
    fireEvent.click(screen.getByRole("button", { name: "CCTV 보기" }));
    expect((await screen.findByRole("status")).textContent).toContain("일부 구간은");
    expect(screen.queryByText(/가는 길에 CCTV 가 없어요/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시" }));
    await waitFor(() => expect(cctvMarkers(adapter.addMarker.mock.calls)).toHaveLength(3));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/일부 구간은/)).toBeNull();
  });

  it("키가 없는 등 실패하면 지도 위에 이유와 다시 버튼", async () => {
    const fetcher = vi
      .fn<CctvFetcher>()
      .mockRejectedValueOnce(new Error("CCTV 서비스 키가 아직 설정되지 않았어요."))
      .mockResolvedValueOnce({ ...ok, cctvs: [] });
    await setup(fetcher);
    fireEvent.click(screen.getByRole("button", { name: "CCTV 보기" }));
    expect((await screen.findByRole("alert")).textContent).toContain("키가 아직 설정되지 않았어요");
    fireEvent.click(screen.getByRole("button", { name: "다시" }));
    expect(await screen.findByText(/가는 길에 CCTV 가 없어요/)).toBeDefined();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("지도에 띄울 CCTV 고르기 (visibleCctvs)", () => {
  // 동서로 곧은 경로 위 1km 간격 CCTV 9곳 (위도 37.5, 경도 0.0113° ≈ 1km)
  const path: [number, number][] = Array.from({ length: 9 }, (_, i) => [127 + i * 0.0113, 37.5]);
  const cams: Cctv[] = path.map((p, i) => ({ ...cam(`c${i}`, i * 1000), position: p, providers: ["tmap"] }));

  it("축소하면 듬성듬성, 확대하면 전부", () => {
    // 줌 10: 40px ≈ 4.9km → 0·5km 만
    expect(visibleCctvs(cams, { zoom: 10, congested: new Set() }).map((c) => c.id)).toEqual(["c0", "c5"]);
    // 줌 15: 40px ≈ 150m → 모두
    expect(visibleCctvs(cams, { zoom: 15, congested: new Set() })).toHaveLength(9);
  });

  it("서행·정체 구간은 모두 띄우고, 고른 것은 늘 띄운다", () => {
    const routes = [{ provider: "tmap" as const, path, traffic: [{ from: 2, to: 5, level: "jam" as const }] }];
    const congested = congestedCctvIds(cams, routes);
    expect([...congested].sort()).toEqual(["c2", "c3", "c4", "c5"]);
    const ids = visibleCctvs(cams, { zoom: 10, congested, selectedId: "c8" }).map((c) => c.id);
    expect(ids).toEqual(["c2", "c3", "c4", "c5", "c8"]);
  });

  it("그 경로에 없는 CCTV 는 그 경로 혼잡도로 판정하지 않는다", () => {
    const routes = [{ provider: "naver" as const, path, traffic: [{ from: 0, to: 8, level: "slow" as const }] }];
    expect(congestedCctvIds(cams, routes).size).toBe(0);
  });
});

describe("시트의 이전·다음은 지도에 보이는 CCTV 만", () => {
  it("가까이 붙어 지도에서 빠진 CCTV 는 건너뛴다", async () => {
    // 반포 바로 옆(같은 점)에 하나 더: 줌 14 에서 40px 안이라 지도에서 빠진다
    const near: Cctv = { ...ok.cctvs[1], id: "반포옆", name: "반포옆 CCTV", distAlongRouteM: 4600 };
    const data: CctvResponse = { ...ok, cctvs: [ok.cctvs[0], ok.cctvs[1], near, ok.cctvs[2]] };
    const { adapter } = await setup(async () => data);
    fireEvent.click(screen.getByRole("button", { name: "CCTV 보기" }));
    await waitFor(() => expect(cctvMarkers(adapter.addMarker.mock.calls).length).toBeGreaterThanOrEqual(3));
    expect(cctvMarkers(adapter.addMarker.mock.calls).some((c) => c[0] === "cctv:반포옆")).toBe(false);
    const onClick = cctvMarkers(adapter.addMarker.mock.calls).find((c) => c[0] === "cctv:반포")![2].onClick as () => void;
    act(() => onClick());
    const sheet = await screen.findByRole("dialog", { name: "CCTV 영상" });
    expect(sheet.textContent).toContain("2 / 3");
    fireEvent.click(screen.getByRole("button", { name: "다음 ▶" }));
    expect(screen.getByRole("dialog").textContent).toContain("서초 CCTV");
  });
});
