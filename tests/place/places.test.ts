import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/server/cache";
import { ProviderResponseError, normalizePois } from "@/lib/server/normalize";
import { cleanQuery, createPlaceService } from "@/lib/place/placeService";
import type { Place } from "@/lib/shared/types";

const pois = JSON.parse(readFileSync(new URL("../../fixtures/tmap/pois_gangnam.json", import.meta.url), "utf8"));

describe("normalizePois", () => {
  const places = normalizePois(pois);

  it("TMAP POI 를 Place 로 바꾼다 (frontLon/frontLat → lng/lat 숫자)", () => {
    expect(places).toHaveLength(5);
    const first = places[0];
    expect(first.name).toBe("강남역[수도권2호선]");
    expect(first.lng).toBeCloseTo(127.02796, 4);
    expect(first.lat).toBeCloseTo(37.49805, 4);
    expect(typeof first.id).toBe("string");
  });

  it("주소는 '시 구 동 · 도로명 번지' 로 만든다", () => {
    expect(places[0].address).toBe("서울 강남구 역삼동 · 강남대로 396");
  });

  it("결과 없음(204 → null)은 빈 배열", () => {
    expect(normalizePois(null)).toEqual([]);
  });

  it("형식이 다르면 에러, 좌표가 없는 항목은 건너뛴다", () => {
    expect(() => normalizePois({})).toThrow(ProviderResponseError);
    const raw = { searchPoiInfo: { pois: { poi: [{ id: "1", name: "좌표 없음" }, pois.searchPoiInfo.pois.poi[0]] } } };
    expect(normalizePois(raw)).toHaveLength(1);
  });
});

describe("cleanQuery", () => {
  it("공백을 정리하고 2글자 미만이면 null", () => {
    expect(cleanQuery("  강남   역 ")).toBe("강남 역");
    expect(cleanQuery("강")).toBeNull();
    expect(cleanQuery(null)).toBeNull();
  });

  it("50자로 자른다", () => {
    expect(cleanQuery("가".repeat(80))).toHaveLength(50);
  });
});

describe("createPlaceService", () => {
  it("짧은 검색어는 공급사를 부르지 않는다", async () => {
    const provider = vi.fn();
    const search = createPlaceService(provider);
    expect(await search("a")).toEqual([]);
    expect(provider).not.toHaveBeenCalled();
  });

  it("같은 검색어는 캐시에서 돌려준다", async () => {
    const provider = vi.fn(async () => pois);
    const search = createPlaceService(provider, { cache: new TtlCache<Place[]>(60_000) });
    const a = await search("강남역");
    const b = await search(" 강남역 ");
    expect(a).toEqual(b);
    expect(provider).toHaveBeenCalledTimes(1);
  });

  it("시간 초과는 에러로 던지고 캐시하지 않는다", async () => {
    let calls = 0;
    const provider = vi.fn((_q: string, signal: AbortSignal) => {
      calls++;
      if (calls === 1) return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
      return Promise.resolve(pois);
    });
    const search = createPlaceService(provider, { timeoutMs: 20, cache: new TtlCache<Place[]>(60_000) });
    await expect(search("강남역")).rejects.toThrow(/응답이 없습니다/);
    expect(await search("강남역")).toHaveLength(5);
  });
});
