/**
 * "가는 길" 주유소 판정: 2026-11-26 헬리오시티→안동역 실제 응답 (TMAP·네이버 경로, 오피넷 경유)으로 확인.
 * 사용자 비교(TMAP 앱 화면): 고속도로에서는 같은 방향 휴게소만 보인다.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { STATION_SEARCH } from "@/lib/shared/config";
import { sideOf } from "@/lib/shared/geo";
import { normalizeNaver, normalizeTmap } from "@/lib/server/normalize";
import { isHighwayStation, shareHighways, stationsAlong } from "@/lib/station/stationService";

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

  it("고속도로 구간 정보가 없으면 방향·거리만 본다 (예전 경로 결과 호환)", () => {
    const kept = stationsAlong(tmap.path, candidates, "diesel").map((s) => s.name);
    expect(kept).toContain("서하남아이씨주유소");
    expect(kept).toContain("㈜비지에프휴먼넷 치악(부산방향)주유소/충전소");
    expect(kept).not.toContain("㈜비지에프휴먼넷 치악(춘천방향)주유소/충전소");
  });

  it("휴게소 주유소 판정: 이름의 휴게소·방향, 또는 고속도로알뜰", () => {
    expect(isHighwayStation({ name: "양평휴게주유소(원주방향)", brand: "SK에너지" })).toBe(true);
    expect(isHighwayStation({ name: "이케이에너지㈜ 단양팔경(부산)주유소/충전소", brand: "고속도로알뜰" })).toBe(true);
    expect(isHighwayStation({ name: "여주휴게소 주유소", brand: "GS칼텍스" })).toBe(true);
    expect(isHighwayStation({ name: "내산주유소", brand: "GS칼텍스" })).toBe(false);
  });
});

describe("자동차전용도로: IC 로 올라탄 국도도 고속도로처럼 (2026-11-27 사용자 캡처, 광주 태전 부근)", () => {
  // 헬리오시티→원주→단양→안동: TMAP 은 대원IC(117 오른쪽 방향)에서 성남이천로(roadType 2 국도, 자동차전용도로)로 올라타
  // 초월IC 까지 간다. 네이버도 같은 길이지만 section·guide 에 표시가 없다.
  const tmapW = normalizeTmap(read("tmap/route_helio-wonju-danyang-andong_opt0.json"), "recommend");
  const [naverW] = normalizeNaver(read("naver/helio-wonju-danyang-andong_traoptimal.json"));
  const inSpans = (r: { path: [number, number][]; highways?: { from: number; to: number }[] }, lng: number) => {
    const i = r.path.findIndex((p) => p[0] >= lng);
    return (r.highways ?? []).some((h) => i >= h.from && i < h.to);
  };
  /** 경로에서 lng 를 지나는 곳의 진행 방향 오른쪽 offsetM 지점 (길 옆 일반 주유소 자리) */
  const rightOf = (path: [number, number][], lng: number, offsetM: number): [number, number] => {
    const i = path.findIndex((p) => p[0] >= lng);
    const [a, b] = [path[i - 1], path[i]];
    const kx = Math.cos((a[1] * Math.PI) / 180) * 111_195;
    const dx = (b[0] - a[0]) * kx;
    const dy = (b[1] - a[1]) * 111_195;
    const len = Math.hypot(dx, dy);
    return [a[0] + ((dy / len) * offsetM) / kx, a[1] + ((-dx / len) * offsetM) / 111_195];
  };
  const TAEJEON = 127.255; // 태전IC 부근
  const local = (path: [number, number][]) => {
    const [lng, lat] = rightOf(path, TAEJEON, 40);
    return { id: "X1", name: "광주태전 일반주유소", brand: "S-OIL", lng, lat, price: 1807 };
  };

  it("TMAP: 대원IC 에서 올라탄 성남이천로는 고속도로 구간, 그 앞 경충대로는 아니다", () => {
    expect(inSpans(tmapW, TAEJEON)).toBe(true);
    expect(inSpans(tmapW, 127.135)).toBe(false); // 경충대로 (성남IC~대원IC)
  });

  it("TMAP: 성남이천로 옆 일반 주유소는 뺀다 (구간 정보가 없던 예전에는 남았다)", () => {
    const s = local(tmapW.path);
    expect(stationsAlong(tmapW.path, [s], "diesel")).toHaveLength(1);
    expect(stationsAlong(tmapW.path, [s], "diesel", tmapW.highways)).toHaveLength(0);
  });

  it("네이버: 표시가 없어도 같은 길의 TMAP 판정을 빌려 뺀다", () => {
    expect(inSpans(naverW, TAEJEON)).toBe(false);
    const [, shared] = shareHighways([tmapW, naverW]);
    const s = local(naverW.path);
    expect(stationsAlong(naverW.path, [s], "diesel", naverW.highways)).toHaveLength(1);
    expect(stationsAlong(naverW.path, [s], "diesel", shared)).toHaveLength(0);
  });

  it("빌려 와도 원래 고속도로 구간은 그대로, 다른 길(시내)은 늘지 않는다", () => {
    const [, shared] = shareHighways([tmapW, naverW]);
    for (const h of naverW.highways!) expect(shared.some((s) => s.from <= h.from && s.to >= h.to)).toBe(true);
    expect(inSpans({ path: naverW.path, highways: shared }, 127.12)).toBe(false); // 분당 시내
  });
});

describe("TMAP 자동차전용도로 판정 규칙", () => {
  const pt = (props: Record<string, unknown>) => ({ type: "Feature", geometry: { type: "Point", coordinates: [127, 37] }, properties: props });
  let x = 127;
  const ln = (name: string, roadType: number) => {
    const a = x;
    x += 0.01;
    return { type: "Feature", geometry: { type: "LineString", coordinates: [[a, 37], [x, 37]] }, properties: { index: 1, name, roadType } };
  };
  const run = (features: unknown[]) => {
    x = 127;
    const built = features.map((f) => (typeof f === "function" ? f() : f));
    const r = normalizeTmap({ features: [pt({ totalTime: 1, totalDistance: 1, totalFare: 0 }), ...built] }, "recommend");
    return r.path.slice(0, -1).map((_, i) => (r.highways ?? []).some((h) => i >= h.from && i < h.to));
  };

  it("IC 방향 안내로 올라탄 국도는 이름이 이어지는 동안만", () => {
    expect(
      run([() => ln("경충대로", 5), pt({ name: "대원IC", turnType: 117, nextRoadName: "성남이천로" }), () => ln("성남이천로", 2), pt({ name: "중원터널", turnType: 121, nextRoadName: "성남이천로" }), () => ln("성남이천로", 2), pt({ name: "교차로", turnType: 13, nextRoadName: "경충대로" }), () => ln("경충대로", 5)]),
    ).toEqual([false, true, true, false]);
  });

  it("교차로 회전 안내가 나오면 같은 이름이어도 끝", () => {
    expect(run([() => ln("A로", 5), pt({ name: "B IC", turnType: 117, nextRoadName: "B로" }), () => ln("B로", 2), pt({ name: "교차로", turnType: 11, nextRoadName: "B로" }), () => ln("B로", 2)])).toEqual([false, true, false]);
  });

  it("고속도로에서 나와 IC 에서 갈라지는 길, 시내 주요도로, IC 앞은 일반도로", () => {
    expect(run([() => ln("중앙 고속도로", 0), pt({ name: "남원주IC", turnType: 117, nextRoadName: "북원로" }), () => ln("북원로", 2)])).toEqual([true, false]);
    expect(run([() => ln("A로", 6), pt({ name: "판교IC", turnType: 118, nextRoadName: "판교로" }), () => ln("판교로", 5)])).toEqual([false, false]);
    expect(run([() => ln("A로", 6), pt({ name: "남원주IC 앞", turnType: 118, nextRoadName: "B로" }), () => ln("B로", 2)])).toEqual([false, false]);
  });

  it("IC 이름이 아닌 지점(교차로 등)의 방향 안내로 올라탄 국도도 (2026-11-27 광주제일 주유소)", () => {
    expect(
      run([() => ln("여수대로", 6), pt({ name: "여수교차로", turnType: 118, nextRoadName: "성남이천로" }), () => ln("성남이천로", 2), pt({ name: "교차로", turnType: 12, nextRoadName: "A로" }), () => ln("A로", 6)]),
    ).toEqual([false, true, false]);
  });

  it("같은 길을 이어 가는 방향 안내에서는 판정이 끊기지 않는다", () => {
    expect(
      run([() => ln("경충대로", 5), pt({ name: "대원IC", turnType: 117, nextRoadName: "성남이천로" }), () => ln("성남이천로", 2), pt({ name: "", turnType: 117, nextRoadName: "성남이천로" }), () => ln("성남이천로", 2)]),
    ).toEqual([false, true, true]);
  });

  it("교차로 좌·우회전으로 들어간 국도는 일반도로", () => {
    expect(run([() => ln("A로", 6), pt({ name: "B사거리", turnType: 13, nextRoadName: "B로" }), () => ln("B로", 2)])).toEqual([false, false]);
  });

  it("JC 는 고속도로에서 갈아타도 자동차전용도로", () => {
    expect(run([() => ln("A 고속도로", 0), pt({ name: "B JC", turnType: 117, nextRoadName: "B로" }), () => ln("B로", 3)])).toEqual([true, true]);
  });
});

describe("일반도로 구간은 길가 주유소만 (2026-11-27 사용자: 여의도 출발, 대방역 옆 네오시티 주유소)", () => {
  it("60m 넘게 떨어진 곳은 오른쪽이어도 빼고, 고속도로 휴게소는 500m 까지 본다", () => {
    const path: [number, number][] = [[126.9, 37.5], [126.9, 37.52]]; // 북쪽으로
    const east = (m: number) => 126.9 + m / (Math.cos((37.51 * Math.PI) / 180) * 111_195);
    const st = (id: string, name: string, m: number) => ({ id, name, brand: "S-OIL", lng: east(m), lat: 37.51, price: 1800 });
    const kept = stationsAlong(path, [st("a", "길가", 40), st("b", "골목 안", 300)], "diesel").map((s) => s.name);
    expect(kept).toEqual(["길가"]);
    const onHighway = stationsAlong(path, [st("c", "OO휴게소주유소(서울방향)", 300)], "diesel", [{ from: 0, to: 1 }]);
    expect(onHighway).toHaveLength(1);
  });

  it("실응답: 길을 벗어나야 하는 곳(297~453m)은 빠지고 길가(15~54m)는 남는다", () => {
    for (const r of [tmap, naver]) {
      const kept = stationsAlong(r.path, candidates, "diesel", r.highways);
      for (const s of kept) if (!s.name.includes("방향")) expect(s.distFromRouteM).toBeLessThanOrEqual(STATION_SEARCH.localMaxDistFromRouteM);
      const names = kept.map((s) => s.name);
      for (const far of ["대원제일주유소", "(주)유진주유소"]) expect(names).not.toContain(far);
    }
  });
});
