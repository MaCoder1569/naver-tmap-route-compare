import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCATION, LOCATION_MESSAGES, browserLocate, resetLocationCache, warmUpLocation } from "@/lib/place/location";
import { fetchReverse } from "@/lib/place/reverseGeocodeClient";

function fakeNavigator(state: PermissionState = "granted") {
  const getCurrentPosition = vi.fn((...args: [PositionCallback, (PositionErrorCallback | null)?, PositionOptions?]) =>
    args[0]({ coords: { longitude: 127.1, latitude: 37.49 }, timestamp: Date.now() } as GeolocationPosition),
  );
  const query = vi.fn(async () => ({ state }) as PermissionStatus);
  vi.stubGlobal("navigator", { geolocation: { getCurrentPosition }, permissions: { query } });
  return { getCurrentPosition, query };
}

describe("현재 위치 (빠르게)", () => {
  beforeEach(() => resetLocationCache());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("GPS 정밀 측위 없이, 최근 위치를 다시 쓰도록 요청한다", async () => {
    const { getCurrentPosition } = fakeNavigator();
    await expect(browserLocate()).resolves.toEqual({ lng: 127.1, lat: 37.49 });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: false, maximumAge: LOCATION.reuseMs });
  });

  it("2분 안에는 다시 묻지 않고, 지나면 다시 묻는다", async () => {
    vi.useFakeTimers();
    const { getCurrentPosition } = fakeNavigator();
    await browserLocate();
    await browserLocate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(LOCATION.reuseMs);
    await browserLocate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(4);
  });

  it("브라우저가 준 위치가 이미 오래됐으면 그 측위 시각 기준으로 2분까지만 쓴다", async () => {
    vi.useFakeTimers();
    const now = Date.now();
    const getCurrentPosition = vi.fn((ok: PositionCallback) =>
      ok({ coords: { longitude: 127.1, latitude: 37.49 }, timestamp: now - (LOCATION.reuseMs - 1000) } as GeolocationPosition),
    );
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    await browserLocate();
    vi.advanceTimersByTime(1000);
    await browserLocate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(4);
  });

  it("실패한 위치는 다시 쓰지 않는다", async () => {
    const getCurrentPosition = vi.fn((_ok: PositionCallback, err?: PositionErrorCallback | null) =>
      err?.({ code: 3 } as GeolocationPositionError),
    );
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    await expect(browserLocate()).rejects.toThrow(LOCATION_MESSAGES.failed);
    await expect(browserLocate()).rejects.toThrow();
    // 한 번 누를 때 빠른 위치 + GPS 두 번씩
    expect(getCurrentPosition).toHaveBeenCalledTimes(4);
  });

  it("빠른 위치와 GPS 위치를 같이 묻는다", async () => {
    const { getCurrentPosition } = fakeNavigator();
    await browserLocate();
    expect(getCurrentPosition.mock.calls.map((c) => c[2]?.enableHighAccuracy)).toEqual([false, true]);
  });

  it("빠른 위치가 시간 초과여도 GPS 위치가 잡히면 한 번에 된다 (2026-12-09 삼성 인터넷 제보)", async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback, err?: PositionErrorCallback | null, opts?: PositionOptions) => {
      if (opts?.enableHighAccuracy) ok({ coords: { longitude: 127.2, latitude: 37.5 }, timestamp: Date.now() } as GeolocationPosition);
      else err?.({ code: 3 } as GeolocationPositionError);
    });
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    await expect(browserLocate()).resolves.toEqual({ lng: 127.2, lat: 37.5 });
  });

  it("GPS가 늦어도 빠른 위치가 먼저 오면 그것을 쓴다", async () => {
    const getCurrentPosition = vi.fn((ok: PositionCallback, _err?: PositionErrorCallback | null, opts?: PositionOptions) => {
      if (!opts?.enableHighAccuracy) ok({ coords: { longitude: 127.3, latitude: 37.6 }, timestamp: Date.now() } as GeolocationPosition);
    });
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    await expect(browserLocate()).resolves.toEqual({ lng: 127.3, lat: 37.6 });
  });

  it("권한 거부만 '권한 필요'로, 시간 초과·위치 없음은 '다시 눌러 달라'로 알린다", async () => {
    const deny = vi.fn((_ok: PositionCallback, err?: PositionErrorCallback | null) =>
      err?.({ code: 1 } as GeolocationPositionError),
    );
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: deny } });
    await expect(browserLocate()).rejects.toThrow(LOCATION_MESSAGES.denied);

    resetLocationCache();
    const unavailable = vi.fn((_ok: PositionCallback, err?: PositionErrorCallback | null) =>
      err?.({ code: 2 } as GeolocationPositionError),
    );
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition: unavailable } });
    await expect(browserLocate()).rejects.toThrow(LOCATION_MESSAGES.failed);
  });

  it("권한을 이미 허락했으면 미리 위치를 잡는다", async () => {
    const { getCurrentPosition } = fakeNavigator("granted");
    const onReady = vi.fn();
    await warmUpLocation(onReady);
    expect(onReady).toHaveBeenCalledWith({ lng: 127.1, lat: 37.49 });
    await browserLocate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });

  it("권한을 아직 안 물었으면 미리 잡지 않는다 (권한 창이 먼저 뜨지 않게)", async () => {
    const { getCurrentPosition } = fakeNavigator("prompt");
    const onReady = vi.fn();
    await warmUpLocation(onReady);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(onReady).not.toHaveBeenCalled();
  });
});

describe("현재 위치 이름 (미리 찾은 것 다시 쓰기)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("멈춘 요청은 5초 뒤 끊고, 다음엔 다시 묻는다", async () => {
    vi.useFakeTimers();
    const stalled = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
    );
    vi.stubGlobal("fetch", stalled);
    const first = fetchReverse(127.5, 37.5);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(first).resolves.toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ place: { name: "다시 찾음", address: "" } })));
    await expect(fetchReverse(127.5, 37.5)).resolves.toEqual({ name: "다시 찾음", address: "" });
  });

  it("같은 자리는 한 번만 묻고, 못 찾았으면 다음에 다시 묻는다", async () => {
    const fetchMock = vi.fn(async () => Response.json({ place: { name: "헬리오시티", address: "" } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchReverse(127.20001, 37.4)).resolves.toEqual({ name: "헬리오시티", address: "" });
    await fetchReverse(127.20002, 37.4);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const failing = vi.fn(async () => new Response("", { status: 502 }));
    vi.stubGlobal("fetch", failing);
    await expect(fetchReverse(127.3, 37.4)).resolves.toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    await fetchReverse(127.3, 37.4);
    expect(failing).toHaveBeenCalledTimes(2);
  });
});
