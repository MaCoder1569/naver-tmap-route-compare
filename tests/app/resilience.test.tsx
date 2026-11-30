// @vitest-environment jsdom
/** 외부 API 하나가 실패하거나 이상한 응답을 줘도 그 부분만 빠지고 나머지는 동작하는지 (2026-11-26 사용자 요청) */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SectionBoundary from "@/components/common/SectionBoundary";
import { fetchPlaces } from "@/lib/place/usePlaceSearch";
import { fetchRoutes } from "@/lib/route/useRouteCompare";
import { fetchStations } from "@/lib/station/useStations";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const respond = (body: string, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
const signal = new AbortController().signal;

describe("클라이언트 API 호출", () => {
  it("장소 검색: 서버가 JSON 이 아닌 오류 페이지를 줘도 알아볼 수 있는 문구", async () => {
    respond("<html>504 Gateway Timeout</html>", 504);
    await expect(fetchPlaces("강남", signal)).rejects.toThrow("장소 검색에 실패했어요. (504)");
  });

  it("경로: 오류 페이지면 문구, 모양이 이상하면 빈 결과", async () => {
    respond("<html></html>", 502);
    await expect(fetchRoutes({ origin: { lng: 127, lat: 37.5 }, destination: { lng: 127.1, lat: 37.4 } }, signal)).rejects.toThrow("(502)");
    respond(JSON.stringify({ results: "x", errors: null }));
    await expect(fetchRoutes({ origin: { lng: 127, lat: 37.5 }, destination: { lng: 127.1, lat: 37.4 } }, signal)).resolves.toEqual({ results: [], errors: [] });
  });

  it("주유소: 모양이 이상한 응답은 화면에 넘기지 않고 오류로", async () => {
    respond(JSON.stringify({ routes: [{ provider: "naver" }] }));
    await expect(fetchStations({ fuel: "diesel", routes: [] }, signal)).rejects.toThrow("주유소 응답 형식");
  });
});

describe("SectionBoundary", () => {
  it("한 부분이 그리다 실패하면 그 부분만 안내로 바뀌고 옆은 그대로", () => {
    const Boom = () => {
      throw new Error("boom");
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <p>경로 카드</p>
        <SectionBoundary fallback={<p>목록을 보여 주지 못했어요</p>}>
          <Boom />
        </SectionBoundary>
      </div>,
    );
    expect(screen.getByText("경로 카드")).toBeDefined();
    expect(screen.getByText("목록을 보여 주지 못했어요")).toBeDefined();
  });
});
