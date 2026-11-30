// @vitest-environment jsdom
/**
 * 경유지 (2026-11-26 사용자: 네이버지도 앱처럼 + 로 추가, − 로 빼기, 순서 바꾸기).
 * 경유지 포함 실제 응답은 아직 없어(키 필요) 요청 형태와 화면 동작만 본다. 응답 정규화는 경유지 없을 때와 같다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppLinks, { TMAP_NO_VIA_LINES } from "@/components/route/AppLinks";
import RouteForm, { dragShift, dropIndex, moveItem } from "@/components/route/RouteForm";
import { WAYPOINTS } from "@/lib/shared/config";
import { naverRouteUrl, naverStops, tmapDropsVias, tmapRouteUrl } from "@/lib/route/deeplink";
import { segmentPositions, waypointAlongs } from "@/lib/shared/geo";
import { fetchNaverDirections } from "@/lib/server/providers/naver";
import { fetchTmapRoute } from "@/lib/server/providers/tmap";
import { BadRequestError, parseRouteRequest } from "@/lib/route/routeRequest";
import { createRouteService, type RouteProviders } from "@/lib/route/routeService";
import { stationsAlong } from "@/lib/station/stationService";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import type { LngLat, Place } from "@/lib/shared/types";
import { naverPrefetchFixture } from "../helpers/naverFixture";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const ORIGIN: LngLat = [126.9707, 37.5547];
const DEST: LngLat = [127.0276, 37.4979];
const WP: LngLat[] = [
  [127.0, 37.53],
  [127.01, 37.51],
];

describe("/api/routes 요청: waypoints", () => {
  const ok = { origin: { lng: ORIGIN[0], lat: ORIGIN[1] }, destination: { lng: DEST[0], lat: DEST[1] } };

  it("경유지를 순서대로 [lng, lat] 로", () => {
    const req = parseRouteRequest({ ...ok, waypoints: WP.map(([lng, lat]) => ({ lng, lat })) });
    expect(req.waypoints).toEqual(WP);
  });

  it("빈 배열이면 경유지 없음", () => {
    expect(parseRouteRequest({ ...ok, waypoints: [] }).waypoints).toBeUndefined();
  });

  it(`최대 ${WAYPOINTS.max}개, 좌표가 이상하면 400`, () => {
    const many = Array.from({ length: WAYPOINTS.max + 1 }, () => ({ lng: 127, lat: 37.5 }));
    expect(() => parseRouteRequest({ ...ok, waypoints: many })).toThrow(BadRequestError);
    expect(() => parseRouteRequest({ ...ok, waypoints: [{ lng: 2.3, lat: 48.8 }] })).toThrow(BadRequestError);
    expect(() => parseRouteRequest({ ...ok, waypoints: "127,37" })).toThrow(BadRequestError);
  });
});

describe("경로 서비스: 경유지 전달과 캐시", () => {
  function fakeProviders(): RouteProviders {
    return {
      naver: vi.fn(async () => naverPrefetchFixture()),
      tmap: vi.fn(async () => read("tmap/route_seoul-gangnam_opt0.json")),
    };
  }

  it("두 공급사에 같은 경유지를 넘기고, 경유지가 다르면 캐시를 따로 쓴다", async () => {
    const providers = fakeProviders();
    const getRoutes = createRouteService(providers);
    const first = await getRoutes({ origin: ORIGIN, destination: DEST, waypoints: WP });
    expect(first.errors).toEqual([]);
    expect((providers.naver as ReturnType<typeof vi.fn>).mock.calls[0][4]).toEqual(WP);
    expect((providers.tmap as ReturnType<typeof vi.fn>).mock.calls[0][4]).toEqual(WP);

    await getRoutes({ origin: ORIGIN, destination: DEST, waypoints: WP });
    expect(providers.tmap).toHaveBeenCalledTimes(1);
    await getRoutes({ origin: ORIGIN, destination: DEST, waypoints: [...WP].reverse() });
    expect(providers.tmap).toHaveBeenCalledTimes(2);
    await getRoutes({ origin: ORIGIN, destination: DEST });
    expect(providers.tmap).toHaveBeenCalledTimes(3);
    expect((providers.tmap as ReturnType<typeof vi.fn>).mock.calls[2][4]).toEqual([]);
  });
});

describe("공급사 요청 형태 (공식 문서 기준)", () => {
  function stubFetch() {
    const fetchMock = vi.fn<(input: unknown, init?: RequestInit) => Promise<Response>>(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NAVER_MAPS_KEY_ID", "id");
    vi.stubEnv("NAVER_MAPS_KEY", "key");
    vi.stubEnv("TMAP_APP_KEY", "key");
    return fetchMock;
  }

  it("네이버 Directions 5: waypoints=lng,lat|lng,lat", async () => {
    const fetchMock = stubFetch();
    await fetchNaverDirections(ORIGIN, DEST, ["traoptimal"], undefined, WP);
    const url = fetchMock.mock.calls[0][0] as URL;
    expect(url.searchParams.get("waypoints")).toBe("127,37.53|127.01,37.51");
    await fetchNaverDirections(ORIGIN, DEST, ["traoptimal"]);
    expect((fetchMock.mock.calls[1][0] as URL).searchParams.has("waypoints")).toBe(false);
  });

  it("TMAP: passList=x,y_x,y", async () => {
    const fetchMock = stubFetch();
    await fetchTmapRoute(ORIGIN, DEST, "0", undefined, WP);
    const body = JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string);
    expect(body.passList).toBe("127,37.53_127.01,37.51");
    await fetchTmapRoute(ORIGIN, DEST, "0");
    expect(JSON.parse((fetchMock.mock.calls[1][1] as RequestInit).body as string).passList).toBeUndefined();
  });
});

describe("앱 연결: 경유지", () => {
  const p = (name: string, lng: number, lat: number) => ({ name, lng, lat });
  const dest = p("강남역", 127.0279, 37.498);
  const vias = [p("A", 127.0, 37.53), p("B", 127.01, 37.51)];
  const station = p("주유소", 127.005, 37.52);

  it("네이버: 경유지를 v1, v2 … 로", () => {
    const url = new URL(naverRouteUrl({ destination: dest, vias }, "x.com").replace("nmap://", "http://x/"));
    expect(url.searchParams.get("v1name")).toBe("A");
    expect(url.searchParams.get("v2name")).toBe("B");
    expect(url.searchParams.get("v3name")).toBeNull();
  });

  it("네이버: 주유소는 경로상 위치 순서대로 경유지 사이에", () => {
    expect(naverStops({ destination: dest, vias, via: station, viaIndex: 1 }).vias.map((v) => v.name)).toEqual(["A", "주유소", "B"]);
    expect(naverStops({ destination: dest, vias, via: station }).vias.map((v) => v.name)).toEqual(["A", "B", "주유소"]);
  });

  it("네이버: 앱 경유지 한도를 넘으면 주유소를 도착지로 (그 앞 경유지까지)", () => {
    const five = ["1", "2", "3", "4", "5"].map((n) => p(n, 127, 37.5));
    const r = naverStops({ destination: dest, vias: five, via: station, viaIndex: 2 });
    expect(r.destination.name).toBe("주유소");
    expect(r.vias.map((v) => v.name)).toEqual(["1", "2"]);
  });

  it("TMAP: 경유지는 넘기지 못하고 도착지로만 (화면에 알림)", () => {
    const url = new URL(tmapRouteUrl({ destination: dest, vias }).replace("tmap://", "http://x/"));
    expect(url.searchParams.get("goalname")).toBe("강남역");
    expect(tmapDropsVias({ destination: dest, vias })).toBe(true);
    expect(tmapDropsVias({ destination: dest })).toBe(false);
  });
});

describe("가는 길 주유소: 경유지에 들렀다 같은 길로 돌아올 때", () => {
  // 동쪽으로 갔다가(경유지) 같은 길로 서쪽으로 돌아오는 경로. 주유소는 길 북쪽 약 33m
  const out: LngLat[] = [
    [127.0, 37.5],
    [127.01, 37.5],
  ];
  const path: LngLat[] = [...out, [127.0, 37.5]];
  const north = { id: "n", name: "북쪽주유소", brand: "SK에너지", lng: 127.005, lat: 37.5003, price: 1700 };
  const south = { id: "s", name: "남쪽주유소", brand: "SK에너지", lng: 127.005, lat: 37.4997, price: 1700 };

  it("북쪽은 가는 길(동쪽) 왼쪽이지만 돌아오는 길(서쪽) 오른쪽이라 남는다", () => {
    const kept = stationsAlong(path, [north, south], "diesel");
    expect(kept.map((s) => s.id).sort()).toEqual(["n", "s"]);
    // 돌아오는 길에서 들르므로 경로상 위치는 첫 구간 길이보다 뒤
    const n = kept.find((s) => s.id === "n")!;
    const firstLeg = segmentPositions([127.01, 37.5], path)[0].distAlongRouteM;
    expect(n.distAlongRouteM).toBeGreaterThan(firstLeg);
  });

  it("한 방향으로만 지나면 예전처럼 왼쪽은 뺀다", () => {
    expect(stationsAlong(out, [north, south], "diesel").map((s) => s.id)).toEqual(["s"]);
  });
});

describe("경유지의 경로상 위치", () => {
  it("같은 길을 오가면 요청 순서대로 앞 경유지 뒤에서 찾는다", () => {
    // 서→동(B 에서 돌아옴)→서. C 는 가는 길 중간에도 있지만 B 다음 경유지라 돌아오는 길의 지점
    const path: LngLat[] = [
      [127.0, 37.5],
      [127.02, 37.5],
      [127.0, 37.5],
    ];
    const B: LngLat = [127.02, 37.5];
    const C: LngLat = [127.01, 37.5];
    const [b, c] = waypointAlongs([B, C], path);
    expect(c).toBeGreaterThan(b);
    // 가는 길 C 자리(약 880m)에 있는 주유소는 B 앞이어야 한다
    expect([b, c].filter((a) => a < 900).length).toBe(0);
  });
});

describe("입력 화면: 경유지 칸", () => {
  const seoul: Place = { id: "s", name: "서울역", address: "", lng: 126.9707, lat: 37.5547 };
  const gangnam: Place = { id: "g", name: "강남역", address: "", lng: 127.028, lat: 37.498 };
  const yongsan: Place = { id: "y", name: "용산역", address: "", lng: 126.9648, lat: 37.5298 };
  const fetcher = vi.fn(async (q: string) => [seoul, gangnam, yongsan].filter((p) => p.name.startsWith(q.slice(0, 2))));

  async function pick(label: string, name: string) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: name } });
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(name) }));
  }

  it("+ 로 계속 추가하고 − 로 빼며, 최대 개수에서 + 가 사라진다", () => {
    render(<RouteForm fetcher={fetcher} />);
    for (let i = 1; i <= WAYPOINTS.max; i++) {
      fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
      expect(screen.getByLabelText(`경유지 ${i}`)).toBeDefined();
    }
    expect(screen.queryByRole("button", { name: "경유지 추가" })).toBeNull();
    expect(screen.getByText(`경유지는 ${WAYPOINTS.max}개까지 넣을 수 있어요`)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "경유지 2 빼기" }));
    expect(screen.queryByLabelText(`경유지 ${WAYPOINTS.max}`)).toBeNull();
    expect(screen.getByRole("button", { name: "경유지 추가" })).toBeDefined();
  });

  it("경유지를 넣어 검색하면 순서대로 넘기고, 빈 경유지 칸은 뺀다", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fetcher} onCompare={onCompare} />);
    await pick("출발지", "서울역");
    await pick("도착지", "강남역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    await pick("경유지 1", "용산역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).toHaveBeenCalledWith(seoul, gangnam, [yongsan]);
  });

  it("경유지에 글자만 넣고 장소를 고르지 않으면 검색 대신 어느 칸인지 알려 주고 목록을 다시 연다", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fetcher} onCompare={onCompare} />);
    await pick("출발지", "서울역");
    await pick("도착지", "강남역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    fireEvent.change(screen.getByLabelText("경유지 1"), { target: { value: "용산" } });
    fireEvent.click(screen.getByLabelText("출발지"));
    fireEvent.focus(screen.getByLabelText("출발지"));
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("경유지 1: 검색 결과에서 장소를 골라 주세요");
    fireEvent.click(await screen.findByRole("button", { name: /용산역/ }));
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).toHaveBeenCalledWith(seoul, gangnam, [yongsan]);
  });

  it("장소를 고른 뒤 같은 이름이 입력으로 한 번 더 들어와도(모바일 한글 입력기) 선택이 유지된다", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fetcher} onCompare={onCompare} />);
    await pick("출발지", "서울역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    await pick("경유지 1", "용산역");
    fireEvent.change(screen.getByLabelText("경유지 1"), { target: { value: "용산역" } });
    await pick("도착지", "강남역");
    fireEvent.change(screen.getByLabelText("도착지"), { target: { value: "강남역" } });
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).toHaveBeenCalledWith(seoul, gangnam, [yongsan]);
  });

  it("손잡이에서 위/아래 키로 순서를 바꾼다 (끌기와 같은 이동)", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fetcher} onCompare={onCompare} />);
    await pick("출발지", "서울역");
    await pick("도착지", "강남역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    await pick("경유지 1", "용산역");
    // 경유지를 맨 위로: 용산역 → 서울역 → 강남역
    fireEvent.keyDown(screen.getByRole("button", { name: "경유지 1 순서 바꾸기" }), { key: "ArrowUp" });
    expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("용산역");
    expect((screen.getByLabelText("경유지 1") as HTMLInputElement).value).toBe("서울역");
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).toHaveBeenCalledWith(yongsan, gangnam, [seoul]);
  });

  it("끄는 동안 사이 칸이 비켜 주고, 놓으면 그 자리로 옮겨진다", async () => {
    const onCompare = vi.fn();
    render(<RouteForm fetcher={fetcher} onCompare={onCompare} />);
    await pick("출발지", "서울역");
    await pick("도착지", "강남역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    await pick("경유지 1", "용산역");
    const handle = screen.getByRole("button", { name: "출발지 순서 바꾸기" });
    // jsdom은 높이가 0이라 한 칸 = 40 + 4px로 본다. 한 칸 반 아래로 끌기
    fireEvent.pointerDown(handle, { clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientY: 100 + 44 * 1.6, pointerId: 1 });
    const rows = document.querySelectorAll<HTMLElement>("[data-stop-row]");
    // 끄는 중: 사이 칸들(경유지·도착지)이 한 칸 위로, 이름은 놓였을 때 기준으로 미리 바뀜
    expect(rows[1].dataset.shift).toBe("-1");
    expect(rows[1].style.transform).toBe("translateY(-44px)");
    expect(rows[2].dataset.shift).toBe("-1");
    expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("용산역");
    expect((screen.getByLabelText("도착지") as HTMLInputElement).value).toBe("서울역");
    fireEvent.pointerUp(handle, { clientY: 100 + 44 * 1.6, pointerId: 1 });
    expect(document.querySelectorAll("[data-shift]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    expect(onCompare).toHaveBeenCalledWith(yongsan, seoul, [gangnam]);
  });

  it("끌기 계산: 놓일 자리와 비켜 줄 방향", () => {
    expect(dropIndex(0, 30, 44, 4)).toBe(1);
    expect(dropIndex(0, 20, 44, 4)).toBe(0);
    expect(dropIndex(1, -500, 44, 4)).toBe(0);
    expect(dropIndex(1, 500, 44, 4)).toBe(3);
    // 0 → 2: 1·2번이 위로
    expect([0, 1, 2, 3].map((i) => dragShift(i, 0, 2))).toEqual([0, -1, -1, 0]);
    // 3 → 1: 1·2번이 아래로
    expect([0, 1, 2, 3].map((i) => dragShift(i, 3, 1))).toEqual([0, 1, 1, 0]);
    expect([0, 1, 2].map((i) => dragShift(i, 1, 1))).toEqual([0, 0, 0]);
  });

  it("바꾸기 버튼은 경유지 순서까지 뒤집는다", async () => {
    render(<RouteForm fetcher={fetcher} />);
    await pick("출발지", "서울역");
    fireEvent.click(screen.getByRole("button", { name: "경유지 추가" }));
    await pick("경유지 1", "용산역");
    await pick("도착지", "강남역");
    fireEvent.click(screen.getByRole("button", { name: "출발지와 도착지 바꾸기" }));
    expect((screen.getByLabelText("출발지") as HTMLInputElement).value).toBe("강남역");
    expect((screen.getByLabelText("경유지 1") as HTMLInputElement).value).toBe("용산역");
    expect((screen.getByLabelText("도착지") as HTMLInputElement).value).toBe("서울역");
  });

  it("moveItem: 범위 밖 이동은 그대로", () => {
    const a = [1, 2, 3];
    expect(moveItem(a, 2, 0)).toEqual([3, 1, 2]);
    expect(moveItem(a, 0, -1)).toBe(a);
  });
});

describe("경유지 포함 실응답 (2026-11-26 헬리오시티→원주역→단양역→안동역)", () => {
  const maxSegM = (path: LngLat[]) =>
    Math.max(...path.slice(1).map((p, i) => segmentPositions(p, [path[i], p])[0].distAlongRouteM));
  const near = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * 88_000, (a[1] - b[1]) * 111_000) < 1_000;

  it("TMAP: 도착 뒤에 붙는 '경유지와 연결된 가상의 라인'은 경로에서 뺀다 (지도에 직선이 생기던 문제)", () => {
    const r = normalizeTmap(read("tmap/route_helio-wonju-danyang-andong_opt0.json"), "recommend");
    expect(near(r.path[r.path.length - 1], [128.6814, 36.5626])).toBe(true);
    expect(maxSegM(r.path)).toBeLessThan(5_000);
    expect(r.distanceM).toBe(230_601);
  });

  it("네이버: 경유지가 있어도 path 는 한 줄로 이어진다", () => {
    const [r] = normalizeNaver(read("naver/helio-wonju-danyang-andong_traoptimal.json"));
    expect(near(r.path[r.path.length - 1], [128.6814, 36.5626])).toBe(true);
    expect(maxSegM(r.path)).toBeLessThan(5_000);
  });
});

describe("TMAP 연결: 경유지가 있으면 확인 팝업", () => {
  const dest = { name: "안동역", lng: 128.68, lat: 36.56 };
  const vias = [{ name: "원주역", lng: 127.92, lat: 37.32 }];

  it("확인을 누르면 열고, 취소하면 열지 않는다", () => {
    const open = vi.fn();
    render(<AppLinks providers={["naver", "tmap"]} link={{ destination: dest, vias }} open={open} />);
    fireEvent.click(screen.getByRole("button", { name: "TMAP 열기" }));
    for (const line of TMAP_NO_VIA_LINES) expect(screen.getByRole("dialog").textContent).toContain(line);
    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "TMAP 열기" }));
    fireEvent.click(screen.getByRole("button", { name: "확인" }));
    expect(open).toHaveBeenCalledWith("tmap", { destination: dest, vias });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("경유지가 없거나 네이버면 바로 연다", () => {
    const open = vi.fn();
    render(<AppLinks providers={["naver", "tmap"]} link={{ destination: dest }} open={open} />);
    fireEvent.click(screen.getByRole("button", { name: "TMAP 열기" }));
    expect(open).toHaveBeenCalledTimes(1);
    cleanup();
    render(<AppLinks providers={["naver", "tmap"]} link={{ destination: dest, vias }} open={open} />);
    fireEvent.click(screen.getByRole("button", { name: "네이버지도 열기" }));
    expect(open).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
