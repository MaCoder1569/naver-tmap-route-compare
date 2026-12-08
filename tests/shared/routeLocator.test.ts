import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { positionOnRoute, routeLocator } from "@/lib/shared/geo";
import { normalizeTmap } from "@/lib/server/normalize";
import type { LngLat } from "@/lib/shared/types";

const read = (p: string) => JSON.parse(readFileSync(`fixtures/${p}`, "utf8"));

describe("routeLocator", () => {
  // 실제 긴 경로 (헬리오시티→안동역, 약 4천 점)
  const path = normalizeTmap(read("tmap/route_helio-andong_opt0.json"), "recommend").path;
  const locate = routeLocator(path, 500);

  it("경로 500m 안 점은 turf(positionOnRoute)와 1m 안으로 같은 위치·방향", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let checked = 0;
    for (let k = 0; k < 120; k++) {
      const base = path[Math.floor(rnd() * path.length)];
      const p: LngLat = [base[0] + (rnd() - 0.5) * 0.012, base[1] + (rnd() - 0.5) * 0.01];
      const exact = positionOnRoute(p, path);
      const fast = locate(p);
      if (exact.distFromRouteM > 499) {
        expect(fast === null || fast.distFromRouteM > 495).toBe(true);
        continue;
      }
      checked++;
      expect(fast).not.toBeNull();
      expect(Math.abs(fast!.distFromRouteM - exact.distFromRouteM)).toBeLessThan(1);
      expect(Math.abs(fast!.distAlongRouteM - exact.distAlongRouteM)).toBeLessThan(1);
      expect(fast!.side).toBe(exact.side);
    }
    expect(checked).toBeGreaterThan(30);
    // 비교 기준인 turf(positionOnRoute)가 4천 점 경로에서 일부러 느려 CI 에서 3.6~5초 걸린다.
    // 기본 5초 제한에 걸려 main 에서도 실패한 적이 있어(2026-11-30, 12-08) 이 테스트만 넉넉히 둔다
  }, 20_000);

  it("먼 점은 null", () => {
    expect(locate([path[0][0] + 0.1, path[0][1] + 0.1])).toBeNull();
  });

  it("주유소 수천 곳도 1초 안에 (2026-11-27: turf 로는 수 초~수십 초)", () => {
    const t0 = performance.now();
    for (let k = 0; k < 5000; k++) locate([path[k % path.length][0] + 0.003, path[k % path.length][1]]);
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  it("점이 드문 긴 대각선 경로도 격자가 커지지 않는다 (2026-11-27 Codex 리뷰)", () => {
    const t0 = performance.now();
    const far = routeLocator([[124, 33], [132, 39]], 500);
    expect(far([128, 36])).not.toBeNull();
    expect(far([128, 37])).toBeNull();
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
