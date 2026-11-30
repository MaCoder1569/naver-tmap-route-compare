import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pathLengthM } from "@/lib/shared/geo";
import { normalizeTmap } from "@/lib/server/normalize";
import { haversineM, pointAtFraction } from "@/lib/shared/pathPoint";
import type { LngLat } from "@/lib/shared/types";

describe("pathPoint", () => {
  it("haversine 은 turf 길이와 0.5% 안에서 같다", () => {
    const raw = JSON.parse(readFileSync(new URL("../../fixtures/tmap/route_seoul-gangnam_opt0.json", import.meta.url), "utf8"));
    const path = normalizeTmap(raw, "recommend").path;
    let sum = 0;
    for (let i = 1; i < path.length; i++) sum += haversineM(path[i - 1], path[i]);
    expect(Math.abs(sum - pathLengthM(path)) / sum).toBeLessThan(0.005);
  });

  it("fraction 지점을 보간한다", () => {
    const path: LngLat[] = [[127, 37], [127.01, 37], [127.02, 37]];
    const mid = pointAtFraction(path, 0.5);
    expect(mid[0]).toBeCloseTo(127.01, 6);
    expect(pointAtFraction(path, 0)).toEqual([127, 37]);
    expect(pointAtFraction(path, 1)[0]).toBeCloseTo(127.02, 6);
    expect(pointAtFraction(path, 0.25)[0]).toBeCloseTo(127.005, 4);
  });
});
