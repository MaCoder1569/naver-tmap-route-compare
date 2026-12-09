import { describe, expect, it, vi } from "vitest";
import { coverBoxes, coverRouteBoxes, createCctvService, pickBoxes, type CctvProvider } from "@/lib/cctv/cctvService";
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

describe("조회 상자 (coverBoxes)", () => {
  const side = ([[a, b], [c, d]]: [LngLat, LngLat]) => Math.max(c - a, d - b);
  const covered = (boxes: [LngLat, LngLat][], [lng, lat]: LngLat) =>
    boxes.some(([[a, b], [c, d]]) => lng >= a && lng <= c && lat >= b && lat <= d);

  it("상자 가로·세로는 한도 안, 경로의 모든 점이 어느 상자엔가 들어간다", () => {
    const diag: LngLat[] = [
      [127.0, 37.0],
      [128.0, 36.2],
    ];
    const boxes = coverBoxes([diag], 0.1);
    expect(boxes.length).toBeGreaterThan(5);
    for (const b of boxes) expect(side(b)).toBeLessThanOrEqual(0.1 + 1e-9);
    for (let t = 0; t <= 1; t += 0.001) expect(covered(boxes, [127 + t, 37 - 0.8 * t])).toBe(true);
  });

  it("동서로 곧은 길도 가늘고 긴 상자 하나로 덮지 않는다 (2026-12-09 영동고속도로 시간 초과)", () => {
    const straight = coverBoxes([[[127.0, 37.5], [128.0, 37.5]]], 0.1);
    expect(straight.length).toBeGreaterThanOrEqual(10);
    for (const b of straight) expect(side(b)).toBeLessThanOrEqual(0.1 + 1e-9);
  });

  it("두 경로가 같은 길이면 한 번만", () => {
    expect(coverBoxes([path, path])).toHaveLength(coverBoxes([path]).length);
  });

  it("옆을 나란히 지나는 두 번째 경로도 100m 안이 덮인다 (Codex 리뷰 예)", () => {
    const a: LngLat[] = [[127, 37.5], [127.1, 37.5]];
    const b: LngLat[] = [[127, 37.5015], [127.1, 37.5015]];
    expect(covered(coverBoxes([a, b]), [127.05, 37.5022])).toBe(true);
  });

  it("상자는 판정 거리만큼 넓다", () => {
    const [[minLng, minLat], [maxLng, maxLat]] = coverBoxes([path])[0];
    expect(minLng).toBeLessThan(127.0);
    expect(minLat).toBeLessThan(37.5);
    expect(maxLat).toBeGreaterThan(37.5);
    expect(maxLng).toBeGreaterThan(127.0);
    expect(127.0 - minLng).toBeLessThan(0.01);
  });
});

describe("createCctvService", () => {
  const raw = (rows: ReturnType<typeof docRow>[]) => ({ response: { data: rows } });

  it("칸마다 고속도로·국도를 부르고, 같은 칸은 캐시에서", async () => {
    const provider = vi.fn<CctvProvider>(async (_b, roadType) => raw(roadType === "ex" ? [docRow("고속", [127.05, 37.5])] : []));
    const find = createCctvService(provider, { cache: new TtlCache(60_000), now: () => 0 });
    const res = await find({ routes: [{ provider: "naver", path }] });
    const cells = pickBoxes(coverRouteBoxes([{ path }])).boxes.length;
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

  it("시간 예산(startDeadlineMs)을 넘기면 남은 상자는 부르지 않고 받은 것만 partial 로", async () => {
    let t = 0;
    const long: LngLat[] = [[127.0, 37.0], [127.6, 36.5]];
    const provider = vi.fn<CctvProvider>(async () => {
      t += 5_000; // 한 번에 5초 걸린다고 치면 12초 예산 안에 몇 건만
      return raw([]);
    });
    const find = createCctvService(provider, { cache: new TtlCache(60_000), now: () => t });
    const res = await find({ routes: [{ provider: "tmap", path: long }] });
    expect(provider.mock.calls.length).toBeLessThan(coverBoxes([long]).length * 2);
    expect(res.partial).toBe(true);
  });

  it("모두 시간 초과면 국가교통정보센터가 응답하지 않았다고 알린다", async () => {
    const slow = createCctvService((_b, _t, signal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))), {
      cache: new TtlCache(60_000),
      timeoutMs: 20,
    });
    await expect(slow({ routes: [{ provider: "naver", path }] })).rejects.toThrow(/국가교통정보센터가 0.02초 안에 응답하지 않았어요. \(\d+건 중 시간 초과 \d+/);
  });

  it("한 건이라도 받았으면 몇 번 실패해도 나머지 상자는 계속 부른다", async () => {
    const long: LngLat[] = [[127.0, 37.0], [127.6, 36.5]];
    let n = 0;
    const provider = vi.fn<CctvProvider>(async () => {
      n++;
      if (n === 1) return raw([]);
      if (n <= 5) throw new Error("느린 상자");
      return raw([]);
    });
    const find = createCctvService(provider, { cache: new TtlCache(60_000), now: () => 0 });
    const res = await find({ routes: [{ provider: "naver", path: long }] });
    expect(provider).toHaveBeenCalledTimes(pickBoxes(coverRouteBoxes([{ path: long }])).boxes.length * 2);
    expect(res.partial).toBe(true);
  });

  it("연결 실패가 2번 나면 남은 상자는 부르지 않고, 몇 분 동안은 ITS 를 부르지 않는다", async () => {
    let t = 0;
    const long: LngLat[] = [[127.0, 37.0], [127.6, 36.5]];
    const provider = vi.fn<CctvProvider>(async () => {
      throw new Error("국가교통정보센터에 연결하지 못했어요 (UND_ERR_CONNECT_TIMEOUT).");
    });
    const find = createCctvService(provider, { cache: new TtlCache(60_000), now: () => t });
    expect(coverBoxes([long]).length * 2).toBeGreaterThan(4);
    await expect(find({ routes: [{ provider: "naver", path: long }] })).rejects.toThrow("UND_ERR_CONNECT_TIMEOUT");
    expect(provider).toHaveBeenCalledTimes(6);
    t = 60_000;
    await expect(find({ routes: [{ provider: "naver", path: long }] })).rejects.toThrow("몇 분 뒤");
    expect(provider).toHaveBeenCalledTimes(6);
    t = 4 * 60_000;
    await expect(find({ routes: [{ provider: "naver", path: long }] })).rejects.toThrow("UND_ERR_CONNECT_TIMEOUT");
    expect(provider).toHaveBeenCalledTimes(12);
  });
});

describe("막히는 칸은 모두, 안 막히는 칸은 띄엄띄엄 (pickBoxes)", () => {
  const long: LngLat[] = Array.from({ length: 61 }, (_, i) => [127 + i * 0.02, 37.5] as LngLat);
  it("막힘 없으면 sparseEvery 칸에 하나", () => {
    const all = coverRouteBoxes([{ path: long }], 0.1);
    const { boxes, cut } = pickBoxes(all, 3, 40);
    expect(boxes.length).toBe(Math.ceil(all.length / 3));
    expect(cut).toBe(false);
  });
  it("막히는 구간이 지나는 칸은 모두 부른다", () => {
    const all = coverRouteBoxes([{ path: long, jams: [[10, 40]] }], 0.1);
    const jamBoxes = all.filter((b) => b.jam);
    expect(jamBoxes.length).toBeGreaterThan(3);
    const { boxes } = pickBoxes(all, 3, 40);
    for (const b of jamBoxes) expect(boxes).toContain(b.bbox);
  });
  it("두 번째 경로만 막혀도 같이 덮인 칸을 막힘으로", () => {
    const all = coverRouteBoxes([{ path: long }, { path: long, jams: [[0, 5]] }], 0.1);
    expect(all.length).toBe(coverRouteBoxes([{ path: long }], 0.1).length);
    expect(all[0].jam).toBe(true);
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
