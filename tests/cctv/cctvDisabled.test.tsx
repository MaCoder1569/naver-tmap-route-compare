// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import RouteCompareApp from "@/components/RouteCompareApp";
import { POST } from "@/app/api/cctv/route";
import { GET } from "@/app/api/cctv/check/route";
import { CCTV_FEATURE } from "@/lib/shared/config";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { RoutesFetcher } from "@/lib/route/useRouteCompare";
import type { Place } from "@/lib/shared/types";
import { mockAdapter } from "../helpers/mockAdapter";

const read = (name: string) => JSON.parse(readFileSync(resolve("fixtures", name), "utf8"));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// 2026-12-18 사용자: Vercel 서버가 ITS 에 연결하지 못해 CCTV 를 화면에서 아예 뺀다 (코드는 남겨 둠)
describe("CCTV 기능 꺼 둠 (CCTV_FEATURE)", () => {
  it("기본 설정은 꺼짐", () => {
    expect(CCTV_FEATURE.enabled).toBe(false);
  });

  it("/api/cctv 와 점검 주소는 ITS 를 부르지 않고 404", async () => {
    vi.stubEnv("ITS_API_KEY", "test-key");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const post = await POST(new Request("http://localhost/api/cctv", { method: "POST", body: "{}" }));
    const check = await GET(new Request("http://localhost/api/cctv/check?size=0.1&type=ex"));
    expect(post.status).toBe(404);
    expect(check.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("지도에 CCTV 버튼이 없고 CCTV 를 부르지 않는다", async () => {
    const naver = normalizeNaver(read("naver/seoul-gangnam_default3.json"));
    const tmap0 = normalizeTmap(read("tmap/route_seoul-gangnam_opt0.json"), "recommend");
    const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
    const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };
    const { create } = mockAdapter();
    const cctvFetcher = vi.fn();
    render(
      <RouteCompareApp
        avgFetcher={() => new Promise(() => {})}
        placeFetcher={async (q) => [seoul, gangnam].filter((p) => p.name === q)}
        routesFetcher={vi.fn<RoutesFetcher>(async () => ({ results: [...naver, tmap0], errors: [] }))}
        cctvFetcher={cctvFetcher}
        createAdapter={create}
      />,
    );
    for (const [label, p] of [["출발지", seoul], ["도착지", gangnam]] as const) {
      fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value: p.name } });
      fireEvent.click(await screen.findByRole("button", { name: new RegExp(p.name) }));
    }
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await screen.findByRole("button", { name: /TMAP 경로/ });
    expect(screen.queryByRole("button", { name: /CCTV/ })).toBeNull();
    expect(cctvFetcher).not.toHaveBeenCalled();
  });
});
