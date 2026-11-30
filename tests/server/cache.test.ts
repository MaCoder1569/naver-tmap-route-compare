import { describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/server/cache";

function fakeClock(start = 0) {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("TtlCache", () => {
  it("TTL 안에서는 값을 돌려주고, 지나면 만료", () => {
    const clock = fakeClock();
    const cache = new TtlCache<string>(60_000, clock.now);
    cache.set("a", "1");
    clock.advance(59_999);
    expect(cache.get("a")).toBe("1");
    clock.advance(1);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it("getOrLoad: 캐시 적중 시 다시 부르지 않는다", async () => {
    const clock = fakeClock();
    const cache = new TtlCache<number>(1_000, clock.now);
    const load = vi.fn().mockResolvedValue(42);
    expect(await cache.getOrLoad("k", load)).toBe(42);
    expect(await cache.getOrLoad("k", load)).toBe(42);
    expect(load).toHaveBeenCalledTimes(1);
    clock.advance(1_000);
    await cache.getOrLoad("k", load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("getOrLoad: 같은 키 동시 요청은 한 번만 부른다", async () => {
    const cache = new TtlCache<number>(1_000);
    let resolve!: (v: number) => void;
    const load = vi.fn(() => new Promise<number>((r) => (resolve = r)));
    const p1 = cache.getOrLoad("k", load);
    const p2 = cache.getOrLoad("k", load);
    resolve(7);
    expect(await Promise.all([p1, p2])).toEqual([7, 7]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("getOrLoad: 실패는 캐시하지 않는다", async () => {
    const cache = new TtlCache<number>(1_000);
    const load = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(1);
    await expect(cache.getOrLoad("k", load)).rejects.toThrow("timeout");
    expect(await cache.getOrLoad("k", load)).toBe(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("최대 개수를 넘으면 가장 오래된 항목부터 지운다", () => {
    const cache = new TtlCache<number>(1_000, Date.now, 2);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.get("b")).toBe(2);
    expect(cache.get("c")).toBe(3);
  });

  it("ttl이 0 이하면 에러", () => {
    expect(() => new TtlCache(0)).toThrow();
  });
});
