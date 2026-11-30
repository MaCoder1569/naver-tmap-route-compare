import { describe, expect, it, vi } from "vitest";
import { ProviderResponseError, normalizeReverseGeocode } from "@/lib/server/normalize";
import { BadRequestError } from "@/lib/route/routeRequest";
import { createReverseService, parseReverseQuery } from "@/lib/place/reverseService";

// 공식 문서의 응답 모양 기준 (실제 응답 확인 전, DESIGN 8장)
const info = (o: Record<string, string>) => ({ addressInfo: o });

describe("normalizeReverseGeocode", () => {
  it("건물명이 있으면 건물명, 주소는 도로명", () => {
    expect(
      normalizeReverseGeocode(
        info({ city_do: "서울특별시", gu_gun: "송파구", legalDong: "가락동", bunji: "913", roadName: "송파대로", buildingIndex: "345", buildingName: "헬리오시티" }),
      ),
    ).toEqual({ name: "헬리오시티", address: "서울특별시 송파구 송파대로 345" });
  });

  it("건물명이 없으면 도로명 주소, 그것도 없으면 동·번지", () => {
    expect(normalizeReverseGeocode(info({ city_do: "서울특별시", gu_gun: "중구", roadName: "세종대로", buildingIndex: "1", buildingName: "" }))).toEqual({
      name: "세종대로 1",
      address: "서울특별시 중구 세종대로 1",
    });
    expect(normalizeReverseGeocode(info({ gu_gun: "중구", legalDong: "회현동", bunji: "1-1" }))?.name).toBe("회현동 1-1");
  });

  it("쓸 만한 값이 없거나 결과가 없으면 null, 형식이 다르면 에러", () => {
    expect(normalizeReverseGeocode(info({ city_do: "서울특별시" }))).toBeNull();
    expect(normalizeReverseGeocode(null)).toBeNull();
    expect(() => normalizeReverseGeocode({ error: {} })).toThrow(ProviderResponseError);
  });
});

describe("reverseService", () => {
  it("lng·lat 검증", () => {
    expect(parseReverseQuery(new URLSearchParams("lng=127.1&lat=37.49"))).toEqual({ lng: 127.1, lat: 37.49 });
    expect(() => parseReverseQuery(new URLSearchParams("lng=0&lat=0"))).toThrow(BadRequestError);
    expect(() => parseReverseQuery(new URLSearchParams("lng=abc&lat=37"))).toThrow(BadRequestError);
    expect(() => parseReverseQuery(new URLSearchParams(""))).toThrow(BadRequestError);
  });

  it("같은 자리(약 10m)는 다시 부르지 않는다", async () => {
    const provider = vi.fn(async () => info({ buildingName: "헬리오시티" }));
    const reverse = createReverseService(provider);
    expect((await reverse(127.10001, 37.49001))?.name).toBe("헬리오시티");
    await reverse(127.10002, 37.49002);
    expect(provider).toHaveBeenCalledTimes(1);
    await reverse(127.2, 37.49);
    expect(provider).toHaveBeenCalledTimes(2);
  });
});
