import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOCATION, browserLocate, resetLocationCache, warmUpLocation } from "@/lib/location";
import { fetchReverse } from "@/lib/reverseGeocodeClient";

function fakeNavigator(state: PermissionState = "granted") {
  const getCurrentPosition = vi.fn((ok: PositionCallback, _err?: PositionErrorCallback | null, _opts?: PositionOptions) =>
    ok({ coords: { longitude: 127.1, latitude: 37.49 } } as GeolocationPosition),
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
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LOCATION.reuseMs);
    await browserLocate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });

  it("실패한 위치는 다시 쓰지 않는다", async () => {
    const getCurrentPosition = vi.fn((_ok: PositionCallback, err?: PositionErrorCallback | null) => err?.({} as GeolocationPositionError));
    vi.stubGlobal("navigator", { geolocation: { getCurrentPosition } });
    await expect(browserLocate()).rejects.toThrow("위치 권한이 필요해요.");
    await expect(browserLocate()).rejects.toThrow();
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
  });

  it("권한을 이미 허락했으면 미리 위치를 잡는다", async () => {
    const { getCurrentPosition } = fakeNavigator("granted");
    const onReady = vi.fn();
    await warmUpLocation(onReady);
    expect(onReady).toHaveBeenCalledWith({ lng: 127.1, lat: 37.49 });
    await browserLocate();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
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
  afterEach(() => vi.unstubAllGlobals());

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
