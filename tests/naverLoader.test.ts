// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadNaverMaps, naverMapsScriptUrl, onNaverAuthFailure, resetNaverMapsLoader } from "@/components/map/NaverMapAdapter";

afterEach(() => {
  resetNaverMapsLoader();
  delete window.naver;
  delete window.navermap_authFailure;
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

const lastScript = () => document.head.querySelector("script") as HTMLScriptElement;

describe("loadNaverMaps", () => {
  it("스크립트 로딩 뒤에 온 인증 실패도 구독자에게 알린다", async () => {
    const p = loadNaverMaps("id");
    window.naver = { maps: { ok: true } };
    lastScript().onload!(new Event("load"));
    await expect(p).resolves.toEqual({ ok: true });
    const cb = vi.fn();
    onNaverAuthFailure(cb);
    window.navermap_authFailure!();
    expect(cb).toHaveBeenCalledTimes(1);
    // 이미 실패했으면 바로 알리고, 다시 불러도 실패
    const late = vi.fn();
    onNaverAuthFailure(late);
    expect(late).toHaveBeenCalledTimes(1);
    await expect(loadNaverMaps("id")).rejects.toThrow(/인증/);
  });

  it("로딩 중 인증 실패면 reject", async () => {
    const p = loadNaverMaps("id");
    window.navermap_authFailure!();
    await expect(p).rejects.toThrow(/인증/);
  });
});

describe("NaverMapAdapter", () => {
  const fakeMaps = (throwing: { on: boolean }) => {
    const boom = () => {
      if (throwing.on) throw new Error("dead");
    };
    function Obj(this: Record<string, unknown>) {
      boom();
      this.setMap = boom;
      this.setOptions = boom;
    }
    return {
      Map: function (this: Record<string, unknown>) {
        this.destroy = boom;
        this.fitBounds = boom;
        this.getZoom = () => 13;
      },
      LatLng: function () {},
      LatLngBounds: function () {},
      Point: function () {},
      Polyline: Obj,
      Marker: Obj,
      InfoWindow: Obj,
      Position: { BOTTOM_LEFT: 1 },
      Event: { addListener: () => ({}), removeListener: boom },
    };
  };

  it("SDK 호출이 터져도 밖으로 던지지 않고 실패를 알린다 (한 번만)", async () => {
    const { NaverMapAdapter } = await import("@/components/map/NaverMapAdapter");
    const throwing = { on: false };
    const a = new NaverMapAdapter(fakeMaps(throwing), document.createElement("div"));
    a.addMarker("m", [127, 37], { html: "x", anchor: [0, 0] });
    const cb = vi.fn();
    onNaverAuthFailure(cb);
    throwing.on = true;
    expect(() => a.drawRoute("r", [[127, 37]], { color: "#000", width: 1, opacity: 1, zIndex: 1 })).not.toThrow();
    expect(() => a.removeMarker("m")).not.toThrow();
    expect(() => a.fitBounds([[127, 37], [127.1, 37.1]])).not.toThrow();
    expect(() => a.destroy()).not.toThrow();
    expect(cb).toHaveBeenCalledTimes(1);
  });
});

describe("GL(소수 줌) 지도", () => {
  it("스크립트 주소에 GL 서브모듈을 붙인다", () => {
    expect(naverMapsScriptUrl("a b")).toBe("https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=a%20b&submodules=gl");
    expect(naverMapsScriptUrl("id", false)).toBe("https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=id");
    loadNaverMaps("id");
    expect(lastScript().src).toContain("submodules=gl");
  });

  const mapsWith = (MapCtor: (opts: Record<string, unknown>) => void) => ({
    Map: function (this: Record<string, unknown>, _el: HTMLElement, opts: Record<string, unknown>) {
      MapCtor(opts);
      this.getZoom = () => 13.4;
    },
    LatLng: function () {},
    Position: { BOTTOM_LEFT: 1 },
    Event: { addListener: () => ({}), removeListener: () => {} },
  });

  it("지도를 gl: true 로 만든다", async () => {
    const { NaverMapAdapter } = await import("@/components/map/NaverMapAdapter");
    const seen: Record<string, unknown>[] = [];
    const a = new NaverMapAdapter(mapsWith((o) => seen.push(o)), document.createElement("div"));
    expect(seen).toHaveLength(1);
    expect(seen[0].gl).toBe(true);
    expect(seen[0].zoom).toBe(12); // 래스터 13과 같은 축척
    expect(a.getZoom()).toBe(13.4);
  });

  it("GL 지도를 못 만들면 일반 지도로 다시 만든다", async () => {
    const { NaverMapAdapter } = await import("@/components/map/NaverMapAdapter");
    const seen: Record<string, unknown>[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    new NaverMapAdapter(
      mapsWith((o) => {
        seen.push(o);
        if (o.gl) throw new Error("no gl");
      }),
      document.createElement("div"),
    );
    expect(seen.map((o) => o.gl)).toEqual([true, undefined]);
    expect(seen.map((o) => o.zoom)).toEqual([12, 13]);
    warn.mockRestore();
  });

  it("줌이 연속으로 바뀌어도 옆으로 옮긴 경로는 한 프레임에 한 번만 다시 그린다", async () => {
    const { NaverMapAdapter } = await import("@/components/map/NaverMapAdapter");
    let zoomCb: () => void = () => {};
    let polylineUpdates = 0;
    const maps = {
      ...mapsWith(() => {}),
      Event: {
        addListener: (_t: unknown, _n: string, cb: () => void) => ((zoomCb = cb), {}),
        removeListener: () => {},
      },
      Polyline: function (this: Record<string, unknown>) {
        this.setOptions = () => polylineUpdates++;
        this.setMap = () => {};
      },
    };
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    const a = new NaverMapAdapter(maps, document.createElement("div"));
    a.drawRoute("r", [[127, 37], [127.01, 37.01]], { color: "#000", width: 4, opacity: 1, zIndex: 1, offsetPx: 3 });
    zoomCb();
    zoomCb();
    zoomCb();
    expect(frames).toHaveLength(1);
    frames[0](0);
    expect(polylineUpdates).toBe(1);
    vi.unstubAllGlobals();
  });

  it("GL 줌은 래스터보다 1 작으니 경로를 옆으로 옮길 때 래스터 줌으로 바꿔 계산한다", async () => {
    const { NaverMapAdapter } = await import("@/components/map/NaverMapAdapter");
    const { offsetLngLatPath } = await import("@/components/map/MapAdapter");
    let drawn: unknown[] = [];
    const maps = {
      ...mapsWith(() => {}),
      LatLng: function (this: Record<string, unknown>, lat: number, lng: number) {
        this.lat = lat;
        this.lng = lng;
      },
      Polyline: function (this: Record<string, unknown>, o: { path: unknown[] }) {
        drawn = o.path;
        this.setOptions = () => {};
        this.setMap = () => {};
      },
    };
    const a = new NaverMapAdapter(maps, document.createElement("div"));
    const path: [number, number][] = [[127, 37], [127.01, 37.01]];
    a.drawRoute("r", path, { color: "#000", width: 4, opacity: 1, zIndex: 1, offsetPx: 3 });
    const want = offsetLngLatPath(path, 3, 14.4).map(([lng, lat]) => ({ lat, lng }));
    expect(drawn).toEqual(want);
  });
});
