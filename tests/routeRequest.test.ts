import { describe, expect, it } from "vitest";
import { BadRequestError, parseRouteRequest } from "@/lib/routeRequest";

const ok = { origin: { lng: 126.9707, lat: 37.5547 }, destination: { lng: 127.0276, lat: 37.4979 } };

describe("parseRouteRequest", () => {
  it("좌표를 [lng, lat] 로 바꾼다", () => {
    expect(parseRouteRequest(ok)).toEqual({ origin: [126.9707, 37.5547], destination: [127.0276, 37.4979] });
  });

  it("providers 를 받고, 다른 값은 거부한다", () => {
    expect(parseRouteRequest({ ...ok, providers: ["tmap"] }).providers).toEqual(["tmap"]);
    expect(parseRouteRequest({ ...ok, providers: [] }).providers).toBeUndefined();
    expect(() => parseRouteRequest({ ...ok, providers: ["kakao"] })).toThrow(BadRequestError);
    expect(() => parseRouteRequest({ ...ok, providers: "naver" })).toThrow(BadRequestError);
  });

  it("options 를 받는다", () => {
    expect(parseRouteRequest({ ...ok, options: ["free", "highway"] }).options).toEqual(["free", "highway"]);
  });

  it.each([
    ["본문이 객체가 아님", null],
    ["origin 없음", { destination: ok.destination }],
    ["좌표가 숫자가 아님", { ...ok, origin: { lng: "126", lat: 37 } }],
    ["국내 범위 밖", { ...ok, origin: { lng: 2.3, lat: 48.8 } }],
    ["모르는 옵션", { ...ok, options: ["teleport"] }],
    ["options 가 배열이 아님", { ...ok, options: "free" }],
  ])("%s 이면 BadRequestError", (_, body) => {
    expect(() => parseRouteRequest(body)).toThrow(BadRequestError);
  });
});
