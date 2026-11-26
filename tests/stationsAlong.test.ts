/**
 * "가는 길" 주유소 판정: 2026-11-26 헬리오시티→안동역 실제 응답 (TMAP·네이버 경로, 오피넷 경유)으로 확인.
 * 사용자 비교(TMAP 앱 화면): 고속도로에서는 같은 방향 휴게소만 보인다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { sideOf } from "@/lib/geo";
import { normalizeNaver, normalizeTmap } from "@/lib/normalize";
import { isHighwayStation, stationsAlong } from "@/lib/stationService";

const read = (p: string) => JSON.parse(readFileSync(resolve("fixtures", p), "utf8"));
const tmap = normalizeTmap(read("tmap/route_helio-andong_opt0.json"), "recommend");
const [naver] = normalizeNaver(read("naver/helio-andong_traoptimal.json"));
const [naverRev] = normalizeNaver(read("naver/andong-helio_traoptimal.json"));
const candidates = (read("opinet/helio-andong_stations_D047.json").stations as { id: string; name: string; brand: string; lng: number; lat: number; price: number }[]);

describe("고속도로 구간", () => {
  it("TMAP roadType 0(고속국도) 과 네이버 고속도로 section 을 경로 구간으로", () => {
    expect(tmap.highways?.length).toBeGreaterThan(0);
    expect(naver.highways?.length).toBeGreaterThan(0);
    for (const h of [...tmap.highways!, ...naver.highways!]) expect(h.from).toBeLessThan(h.to);
    // 218km 중 고속도로가 대부분
    const share = (r: typeof tmap) => r.highways!.reduce((n, h) => n + h.to - h.from, 0) / (r.path.length - 1);
    expect(share(tmap)).toBeGreaterThan(0.7);
    expect(share(naver)).toBeGreaterThan(0.7);
  });
});

describe("네이버 고속도로: section 에 없는 구간은 guide 진입~출구로", () => {
  // 안동역→헬리오시티: section 은 중앙·광주원주·중부(159~2341)뿐이고 수도권제1순환은 빠져 있다.
  // guide: 159 "서안동IC … 고속도로 진입", 2453 "송파IC … 고속도로 출구"
  it("진입부터 출구까지 고속도로로 본다", () => {
    expect(naverRev.highways).toEqual([{ from: 159, to: 2453 }]);
  });

  it("순환선 옆 일반도로 주유소는 빼고, 같은 방향 휴게소는 남긴다 (2026-11-26 사용자 캡처)", () => {
    const kept = stationsAlong(naverRev.path, candidates, "diesel", naverRev.highways).map((s) => s.name);
    expect(kept).not.toContain("동서울주유소 ㈜그린에너지");
    expect(kept).not.toContain("㈜이아이디 서하남고속주유소 지점");
    expect(kept).not.toContain("서하남배다리주유소");
    expect(kept).toContain("서하남(판교방향)주유소");
  });
});

describe("sideOf", () => {
  it("북쪽으로 갈 때 동쪽은 오른쪽, 서쪽은 왼쪽", () => {
    expect(sideOf([127.001, 37.5], [127, 37.4], [127, 37.6])).toBe("right");
    expect(sideOf([126.999, 37.5], [127, 37.4], [127, 37.6])).toBe("left");
  });
});

describe("stationsAlong: 가는 길에 들를 수 있는 곳만", () => {
  for (const r of [tmap, naver]) {
    it(`${r.provider}: 같은 방향 휴게소는 남기고 반대 방향·고속도로 옆 일반도로·왼쪽은 뺀다`, () => {
      const kept = stationsAlong(r.path, candidates, "diesel", r.highways).map((s) => s.name);
      expect(kept).toContain("㈜비지에프휴먼넷 치악(부산방향)주유소/충전소");
      expect(kept).not.toContain("㈜비지에프휴먼넷 치악(춘천방향)주유소/충전소");
      for (const local of ["내산주유소", "SK만종주유소", "신평주유소", "신림주유소", "두월self주유소"]) expect(kept).not.toContain(local);
      // 시내 구간: 진행 방향 오른쪽은 남기고 왼쪽은 뺀다
      expect(kept).toContain("서하남아이씨주유소");
      expect(kept).not.toContain("HD현대오일뱅크㈜직영 잠실셀프주유소");
      expect(kept).not.toContain("신한국주유소");
    });
  }

  it("고속도로 구간 정보가 없으면 방향만 본다 (예전 경로 결과 호환)", () => {
    const kept = stationsAlong(tmap.path, candidates, "diesel").map((s) => s.name);
    expect(kept).toContain("내산주유소");
    expect(kept).not.toContain("㈜비지에프휴먼넷 치악(춘천방향)주유소/충전소");
  });

  it("휴게소 주유소 판정: 이름의 휴게소·방향, 또는 고속도로알뜰", () => {
    expect(isHighwayStation({ name: "양평휴게주유소(원주방향)", brand: "SK에너지" })).toBe(true);
    expect(isHighwayStation({ name: "이케이에너지㈜ 단양팔경(부산)주유소/충전소", brand: "고속도로알뜰" })).toBe(true);
    expect(isHighwayStation({ name: "여주휴게소 주유소", brand: "GS칼텍스" })).toBe(true);
    expect(isHighwayStation({ name: "내산주유소", brand: "GS칼텍스" })).toBe(false);
  });
});
