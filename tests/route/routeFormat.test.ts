import { describe, expect, it } from "vitest";
import { fasterOf, formatDistance, formatDuration, formatEta, formatWon } from "@/lib/route/routeFormat";
import type { RouteResult } from "@/lib/shared/types";

const r = (provider: "naver" | "tmap", durationSec: number): RouteResult => ({
  provider, option: "recommend", durationSec, distanceM: 1000, tollFare: 0, path: [[127, 37.5], [127.01, 37.5]],
});

describe("routeFormat", () => {
  it("시간은 분 단위로 반올림해 시간·분으로 쓴다", () => {
    expect(formatDuration(29)).toBe("0분");
    expect(formatDuration(32 * 60 + 20)).toBe("32분");
    expect(formatDuration(65 * 60)).toBe("1시간 5분");
    expect(formatDuration(120 * 60)).toBe("2시간");
  });

  it("거리는 1km 미만 m, 100km 미만 소수 한 자리", () => {
    expect(formatDistance(850)).toBe("850m");
    expect(formatDistance(11_320)).toBe("11.3km");
    expect(formatDistance(123_456)).toBe("123km");
  });

  it("요금은 천 단위 쉼표", () => {
    expect(formatWon(0)).toBe("0원");
    expect(formatWon(12_300)).toBe("12,300원");
  });

  it("도착 예정 시각", () => {
    const now = new Date("2026-11-25T06:00:00Z"); // 서울 15:00
    expect(formatEta(52 * 60, now, "Asia/Seoul")).toBe("오후 3:52 도착");
  });

  it("더 빠른 쪽과 차이(분), 1분 미만이면 없음", () => {
    expect(fasterOf([r("naver", 32 * 60), r("tmap", 29 * 60)])).toEqual({ provider: "tmap", minutes: 3 });
    expect(fasterOf([r("naver", 600), r("tmap", 620)])).toBeNull();
    expect(fasterOf([r("naver", 600)])).toBeNull();
  });
});
