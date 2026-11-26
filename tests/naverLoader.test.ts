// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadNaverMaps, onNaverAuthFailure, resetNaverMapsLoader } from "@/components/map/NaverMapAdapter";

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
