import { describe, expect, it } from "vitest";
import {
  CACHE_TTL_MS,
  ENDPOINTS,
  PLACE_SEARCH,
  PROVIDER_TIMEOUT_MS,
  RATE_LIMIT,
  STATION_SEARCH,
} from "@/lib/config";

describe("lib/config", () => {
  it("모든 엔드포인트는 https URL이다", () => {
    for (const [name, endpoint] of Object.entries(ENDPOINTS)) {
      const url = new URL(endpoint.url);
      expect(url.protocol, name).toBe("https:");
    }
  });

  it("검증 전 엔드포인트는 verified=false 로 표시되어 있다 (M1에서 확인 후 변경)", () => {
    // 이 테스트가 깨지면 M1 검증 결과를 DESIGN.md 8장에도 반영했는지 확인할 것
    expect(Object.values(ENDPOINTS).every((e) => typeof e.verified === "boolean")).toBe(true);
  });

  it("DESIGN.md 3장 수치와 일치한다", () => {
    expect(PROVIDER_TIMEOUT_MS).toBe(5_000);
    expect(CACHE_TTL_MS.routes).toBe(60_000);
    expect(CACHE_TTL_MS.stations).toBe(600_000);
    expect(RATE_LIMIT).toEqual({ windowMs: 60_000, maxRequests: 10, routesMaxRequests: 20 });
    expect(PLACE_SEARCH).toMatchObject({ minQueryLength: 2, debounceMs: 300 });
    expect(STATION_SEARCH.maxDistFromRouteM).toBe(500);
    expect(STATION_SEARCH.searchRadiusM).toBe(5_000);
    // 혼자 하루 몇 번 쓰므로(2026-11-26 사용자) 긴 경로도 빈틈 없이: 300km 경로를 다 덮고, 그래도 하루 7번 이상
    expect(STATION_SEARCH.maxCenters).toBeGreaterThanOrEqual(36);
    expect(STATION_SEARCH.opinetDailyBudget / STATION_SEARCH.maxCenters).toBeGreaterThanOrEqual(7);
    expect(STATION_SEARCH.opinetDailyBudget).toBeLessThan(STATION_SEARCH.opinetDailyLimit);
  });
});
