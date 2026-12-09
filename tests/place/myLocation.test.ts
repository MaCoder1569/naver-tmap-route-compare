import { afterEach, describe, expect, it, vi } from "vitest";
import { headingChanged, watchMyLocation, whenLocationGranted } from "@/lib/place/myLocation";
import { LOCATION_MESSAGES } from "@/lib/place/location";
import { myLocationHtml } from "@/components/map/pins";

afterEach(() => vi.unstubAllGlobals());

const pos = (coords: Partial<GeolocationCoordinates>) => ({
  coords: { latitude: 37.55, longitude: 126.97, accuracy: 20, heading: null, speed: null, ...coords },
  timestamp: Date.now(),
});

describe("지도 내 위치", () => {
  it("위치를 따라가고, 멈추면 watch 를 해제한다", () => {
    const clearWatch = vi.fn();
    let ok: (p: unknown) => void = () => {};
    vi.stubGlobal("navigator", { geolocation: { watchPosition: (s: typeof ok) => ((ok = s), 7), clearWatch } });
    const fixes: unknown[] = [];
    const stop = watchMyLocation((f) => fixes.push(f), () => {});
    ok(pos({}));
    ok(pos({ heading: 90, speed: 10 }));
    ok(pos({ heading: 90, speed: 0 }));
    expect(fixes).toEqual([
      { lng: 126.97, lat: 37.55, accuracyM: 20, heading: null },
      { lng: 126.97, lat: 37.55, accuracyM: 20, heading: 90 },
      { lng: 126.97, lat: 37.55, accuracyM: 20, heading: null },
    ]);
    stop();
    expect(clearWatch).toHaveBeenCalledWith(7);
  });

  it("권한 거부는 권한 문구로, 위치 없음은 다시 눌러 달라는 문구로", () => {
    let fail: (e: { code: number }) => void = () => {};
    vi.stubGlobal("navigator", { geolocation: { watchPosition: (_s: unknown, e: typeof fail) => ((fail = e), 1), clearWatch() {} } });
    const errs: [string, boolean][] = [];
    watchMyLocation(() => {}, (m, d) => errs.push([m, d]));
    fail({ code: 1 });
    fail({ code: 3 });
    expect(errs).toEqual([
      [LOCATION_MESSAGES.denied, true],
      [LOCATION_MESSAGES.failed, false],
    ]);
  });

  it("위치를 지원하지 않으면 오류만 알리고 멈추지 않는다", () => {
    vi.stubGlobal("navigator", {});
    const onError = vi.fn();
    expect(() => watchMyLocation(() => {}, onError)()).not.toThrow();
    expect(onError).toHaveBeenCalledWith(LOCATION_MESSAGES.unsupported, false);
  });

  it("권한이 이미 허용이면 바로, 아니면 허용으로 바뀔 때 켠다 (화면을 열자마자 묻지 않음)", async () => {
    let change: () => void = () => {};
    const status = { state: "prompt", addEventListener: (_: string, cb: () => void) => (change = cb), removeEventListener() {} };
    vi.stubGlobal("navigator", { permissions: { query: vi.fn().mockResolvedValue(status) } });
    const onGranted = vi.fn();
    whenLocationGranted(onGranted);
    await Promise.resolve();
    await Promise.resolve();
    expect(onGranted).not.toHaveBeenCalled();
    status.state = "granted";
    change();
    expect(onGranted).toHaveBeenCalledTimes(1);
  });

  it("방향은 8° 이상 바뀔 때만 다시 그린다 (360° 넘어가는 경우 포함)", () => {
    expect(headingChanged(10, 15)).toBe(false);
    expect(headingChanged(10, 20)).toBe(true);
    expect(headingChanged(356, 2)).toBe(false);
    expect(headingChanged(null, 0)).toBe(true);
    expect(headingChanged(null, null)).toBe(false);
  });

  it("방향을 알면 부채꼴, 모르면 점만", () => {
    expect(myLocationHtml(45)).toContain("rotate(45 ");
    expect(myLocationHtml(null)).not.toContain("rotate(");
  });
});
