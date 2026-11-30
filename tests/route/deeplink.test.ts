import { describe, expect, it, vi } from "vitest";
import { androidIntentUrl, detectPlatform, naverRouteUrl, openRouteInApp, tmapRouteUrl } from "@/lib/route/deeplink";

const seoul = { name: "서울역[KTX정차역]", lng: 126.96913336, lat: 37.55326112 };
const gangnam = { name: "강남역 2호선", lng: 127.0279629, lat: 37.49804637 };
const station = { name: "S-OIL 동자동&주유소", lng: 126.97232, lat: 37.55021 };

describe("deeplink", () => {
  it("네이버: 출발·도착·appname, 이름은 인코딩", () => {
    const url = naverRouteUrl({ start: seoul, destination: gangnam }, "example.com");
    expect(url).toBe(
      "nmap://route/car?slat=37.5532611&slng=126.9691334&sname=%EC%84%9C%EC%9A%B8%EC%97%AD%5BKTX%EC%A0%95%EC%B0%A8%EC%97%AD%5D" +
        "&dlat=37.4980464&dlng=127.0279629&dname=%EA%B0%95%EB%82%A8%EC%97%AD%202%ED%98%B8%EC%84%A0&appname=example.com",
    );
  });

  it("네이버: 출발이 없으면 현재 위치, 경유지는 v1", () => {
    const url = new URL(naverRouteUrl({ destination: gangnam, via: station }, "example.com").replace("nmap://", "http://x/"));
    expect(url.searchParams.get("slat")).toBeNull();
    expect(url.searchParams.get("v1name")).toBe("S-OIL 동자동&주유소");
    expect(url.searchParams.get("v1lat")).toBe("37.55021");
  });

  it("TMAP: goalname/goalx(경도)/goaly(위도), 출발은 start*", () => {
    const url = new URL(tmapRouteUrl({ start: seoul, destination: gangnam }).replace("tmap://", "http://x/"));
    expect(url.pathname).toBe("/route");
    expect(url.searchParams.get("goalname")).toBe("강남역 2호선");
    expect(url.searchParams.get("goalx")).toBe("127.0279629");
    expect(url.searchParams.get("goaly")).toBe("37.4980464");
    expect(url.searchParams.get("startname")).toBe("서울역[KTX정차역]");
    expect(url.searchParams.get("startx")).toBe("126.9691334");
    expect(url.searchParams.get("rGoX")).toBeNull();
  });

  it("TMAP: 출발이 없으면 현재 위치, 경유지는 그 지점을 목적지로", () => {
    const url = new URL(tmapRouteUrl({ destination: gangnam, via: station }).replace("tmap://", "http://x/"));
    expect(url.searchParams.get("startx")).toBeNull();
    expect(url.searchParams.get("goalname")).toBe("S-OIL 동자동&주유소");
    expect(url.searchParams.get("goaly")).toBe("37.55021");
  });

  it("TMAP 안드로이드 intent 는 route 호스트와 goal* 를 그대로", () => {
    const navigate = vi.fn();
    openRouteInApp("tmap", { destination: gangnam }, { ua: "Android", host: "h", navigate, isHidden: () => false, setTimer: vi.fn() });
    expect(navigate.mock.calls[0][0]).toBe(
      "intent://route?goalname=%EA%B0%95%EB%82%A8%EC%97%AD%202%ED%98%B8%EC%84%A0&goalx=127.0279629&goaly=37.4980464#Intent;scheme=tmap;package=com.skt.tmap.ku;end",
    );
  });

  it("안드로이드 intent:// 는 패키지를 달아 앱이 없으면 스토어로", () => {
    expect(androidIntentUrl("nmap://route/car?dlat=1", "naver")).toBe("intent://route/car?dlat=1#Intent;scheme=nmap;package=com.nhn.android.nmap;end");
    expect(androidIntentUrl("tmap://route?goalx=1", "tmap")).toBe("intent://route?goalx=1#Intent;scheme=tmap;package=com.skt.tmap.ku;end");
  });

  it("플랫폼 판별 (카카오톡 인앱 포함)", () => {
    expect(detectPlatform("Mozilla/5.0 (Linux; Android 14; SM-S918N) KAKAOTALK 10.0")).toBe("android");
    expect(detectPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) KAKAOTALK")).toBe("ios");
    expect(detectPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("desktop");
  });

  it("iOS 는 앱이 안 열리면 스토어로, 열려서 화면이 숨겨지면 그대로", () => {
    const run = (hidden: boolean) => {
      const navigate = vi.fn();
      let timer: () => void = () => {};
      openRouteInApp("tmap", { destination: gangnam }, {
        ua: "iPhone", host: "example.com", navigate, isHidden: () => hidden, setTimer: (fn) => (timer = fn),
      });
      timer();
      return navigate.mock.calls.map((c) => c[0] as string);
    };
    expect(run(false)).toEqual([expect.stringMatching(/^tmap:\/\/route\?/), "https://apps.apple.com/kr/app/id431589174"]);
    expect(run(true)).toHaveLength(1);
  });

  it("안드로이드는 intent 한 번", () => {
    const navigate = vi.fn();
    openRouteInApp("naver", { destination: gangnam }, { ua: "Android", host: "h", navigate, isHidden: () => false, setTimer: vi.fn() });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0][0]).toMatch(/^intent:\/\/route\/car\?.*package=com\.nhn\.android\.nmap;end$/);
  });
});
