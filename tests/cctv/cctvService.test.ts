import { describe, expect, it, vi } from "vitest";
import { cellBounds, cctvsAlong, coverCells, createCctvService, type CctvProvider } from "@/lib/cctv/cctvService";
import { parseCctvRequest } from "@/lib/cctv/cctvRequest";
import { isPlayableUrl, mediaOf } from "@/lib/cctv/cctvView";
import { normalizeItsCctv } from "@/lib/server/normalize";
import { BadRequestError } from "@/lib/route/routeRequest";
import { TtlCache } from "@/lib/server/cache";
import type { LngLat } from "@/lib/shared/types";

/*
 * ⚠️ 아래 ITS 입력은 실제 응답이 아니다. ITS 키가 없어(2026-12-08) 공개 문서에 적힌 필드 이름만으로 만든 최소 입력이며,
 * 정규화가 문서 형태를 읽는지만 본다. 실제 응답을 받으면(scripts/check-its.sh) fixtures/its/ 로 바꾼다.
 */
const docRow = (name: string, [lng, lat]: LngLat, url = "https://example.invalid/live.m3u8") => ({
  cctvname: name,
  coordx: lng,
  coordy: lat,
  cctvurl: url,
  cctvformat: "HLS",
});

// 동서로 곧은 약 8.8km 경로 (위도 37.5)
const path: LngLat[] = [
  [127.0, 37.5],
  [127.1, 37.5],
];

describe("normalizeItsCctv (문서 형태 기준, 실응답 미확인)", () => {
  it("response.data 배열을 읽고 좌표·주소 없는 항목은 버린다", () => {
    const out = normalizeItsCctv({
      response: { data: [docRow("가", [127.01, 37.5]), { cctvname: "좌표없음", cctvurl: "https://x" }, { ...docRow("나", [127.02, 37.5]), cctvurl: "" }] },
    });
    expect(out).toEqual([{ name: "가", lng: 127.01, lat: 37.5, url: "https://example.invalid/live.m3u8", format: "HLS" }]);
  });

  it("대문자 필드, 숫자 문자열 좌표, 한 곳만 객체로 와도 읽는다", () => {
    const out = normalizeItsCctv({ data: { CCTVNAME: "다", COORDX: "127.03", COORDY: "37.5", CCTVURL: "https://a/b.m3u8", CCTVFORMAT: "HLS" } });
    expect(out).toEqual([{ name: "다", lng: 127.03, lat: 37.5, url: "https://a/b.m3u8", format: "HLS" }]);
  });

  it("데이터가 없으면 빈 목록, 객체가 아니면 오류", () => {
    expect(normalizeItsCctv({ response: { data: [] } })).toEqual([]);
    expect(normalizeItsCctv({ response: {} })).toEqual([]);
    expect(() => normalizeItsCctv("<html>")).toThrow(/국가교통정보센터/);
  });
});

describe("조회 칸", () => {
  it("긴 선분도 사이 칸을 빠뜨리지 않는다", () => {
    const cells = coverCells([[[127.0, 37.55], [127.45, 37.55]]], 0.1);
    expect(cells.map((c) => c[0])).toEqual([1270, 1271, 1272, 1273, 1274]);
    expect(new Set(cells.map((c) => c[1]))).toEqual(new Set([375]));
  });

  it("대각선 선분이 모서리를 지나는 칸도 넣는다 (Codex 리뷰 예)", () => {
    const keys = coverCells([[[127.08, 37.59], [127.16, 37.61]]], 0.1).map((c) => c.join(","));
    expect(keys.sort()).toEqual(["1270,375", "1271,375", "1271,376"]);
  });

  it("두 경로가 같은 칸을 지나면 한 번만", () => {
    expect(coverCells([path, path], 0.1)).toHaveLength(coverCells([path], 0.1).length);
  });

  it("칸 경계 상자는 판정 거리만큼 넓다", () => {
    const [[minLng, minLat], [maxLng, maxLat]] = cellBounds([1270, 375], 0.1);
    expect(minLng).toBeLessThan(127.0);
    expect(minLat).toBeLessThan(37.5);
    expect(maxLng).toBeGreaterThan(127.1);
    expect(maxLat).toBeGreaterThan(37.6);
    expect(127.0 - minLng).toBeLessThan(0.01);
  });
});

describe("cctvsAlong", () => {
  const near = (lng: number, dLatM: number): LngLat => [lng, 37.5 + dLatM / 111_000];
  it("경로 100m 안만, 출발지부터 순서대로, 같은 CCTV 는 한 번", () => {
    const found = [
      { cctv: { ...normalizeItsCctv({ data: [docRow("멀리", near(127.05, 300))] })[0] }, roadType: "its" as const },
      { cctv: normalizeItsCctv({ data: [docRow("뒤", near(127.08, 30))] })[0], roadType: "ex" as const },
      { cctv: normalizeItsCctv({ data: [docRow("앞", near(127.02, -50))] })[0], roadType: "its" as const },
      { cctv: normalizeItsCctv({ data: [docRow("앞", near(127.02, -50))] })[0], roadType: "its" as const },
    ];
    const out = cctvsAlong([{ provider: "naver", path }], found);
    expect(out.map((c) => c.name)).toEqual(["앞", "뒤"]);
    expect(out[0].providers).toEqual(["naver"]);
    expect(out[0].distAlongRouteM).toBeGreaterThan(1_600);
    expect(out[0].distAlongRouteM).toBeLessThan(1_900);
    expect(out[1].roadType).toBe("ex");
  });

  it("두 경로 모두 지나면 둘 다 표시", () => {
    const found = [{ cctv: normalizeItsCctv({ data: [docRow("공통", near(127.05, 0))] })[0], roadType: "ex" as const }];
    const other: LngLat[] = [[127.0, 37.5005], [127.1, 37.5005]];
    expect(cctvsAlong([{ provider: "naver", path }, { provider: "tmap", path: other }], found)[0].providers).toEqual(["naver", "tmap"]);
  });
});

describe("createCctvService", () => {
  const raw = (rows: ReturnType<typeof docRow>[]) => ({ response: { data: rows } });

  it("칸마다 고속도로·국도를 부르고, 같은 칸은 캐시에서", async () => {
    const provider = vi.fn<CctvProvider>(async (_b, roadType) => raw(roadType === "ex" ? [docRow("고속", [127.05, 37.5])] : []));
    const find = createCctvService(provider, { cache: new TtlCache(60_000), now: () => 0 });
    const res = await find({ routes: [{ provider: "naver", path }] });
    const cells = coverCells([path]).length;
    expect(provider).toHaveBeenCalledTimes(cells * 2);
    expect(res.cctvs.map((c) => c.name)).toEqual(["고속"]);
    expect(res.partial).toBe(false);
    await find({ routes: [{ provider: "tmap", path }] });
    expect(provider).toHaveBeenCalledTimes(cells * 2);
  });

  it("일부 칸이 실패하면 partial, 모두 실패하면 오류", async () => {
    const some = createCctvService(async (_b, roadType) => {
      if (roadType === "its") throw new Error("국도 실패");
      return raw([]);
    }, { cache: new TtlCache(60_000) });
    expect((await some({ routes: [{ provider: "naver", path }] })).partial).toBe(true);
    const none = createCctvService(async () => {
      throw new Error("키 없음");
    }, { cache: new TtlCache(60_000) });
    await expect(none({ routes: [{ provider: "naver", path }] })).rejects.toThrow("키 없음");
  });

  it("모두 시간 초과면 국가교통정보센터가 응답하지 않았다고 알린다", async () => {
    const slow = createCctvService((_b, _t, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))), {
      cache: new TtlCache(60_000),
      timeoutMs: 20,
    });
    await expect(slow({ routes: [{ provider: "naver", path }] })).rejects.toThrow("국가교통정보센터가 0.02초 안에 응답하지 않았어요.");
  });
});

describe("parseCctvRequest", () => {
  it("경로 1~2개, provider 중복 금지", () => {
    expect(parseCctvRequest({ routes: [{ provider: "naver", path }] }).routes).toHaveLength(1);
    expect(() => parseCctvRequest({ routes: [] })).toThrow(BadRequestError);
    expect(() => parseCctvRequest({ routes: [{ provider: "naver", path }, { provider: "naver", path }] })).toThrow(BadRequestError);
    expect(() => parseCctvRequest({ routes: [{ provider: "kakao", path }] })).toThrow(BadRequestError);
    expect(() => parseCctvRequest({ routes: [{ provider: "naver", path: [[0, 0], [1, 1]] }] })).toThrow(BadRequestError);
  });
});

describe("cctvView", () => {
  it("재생 방식과 https 여부", () => {
    expect(mediaOf({ streamUrl: "https://a/live.m3u8?token=1", format: "" })).toBe("hls");
    expect(mediaOf({ streamUrl: "https://a/x", format: "HLS" })).toBe("hls");
    expect(mediaOf({ streamUrl: "https://a/x.jpg", format: "" })).toBe("image");
    expect(mediaOf({ streamUrl: "https://a/x.mp4", format: "MP4" })).toBe("video");
    expect(isPlayableUrl("http://a/x.m3u8")).toBe(false);
    expect(isPlayableUrl("https://a/x.m3u8")).toBe(true);
  });
});
