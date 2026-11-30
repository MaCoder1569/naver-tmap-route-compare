import { describe, expect, it } from "vitest";
import { RateLimiter } from "@/lib/server/rateLimit";

function fakeClock() {
  let t = 0;
  return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe("RateLimiter", () => {
  it("기본값: 분당 10회 허용, 11번째는 거절", () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(undefined, undefined, clock.now);
    for (let i = 0; i < 10; i++) {
      expect(limiter.check("1.1.1.1").allowed).toBe(true);
    }
    const blocked = limiter.check("1.1.1.1");
    expect(blocked).toEqual({ allowed: false, remaining: 0, retryAfterMs: 60_000 });
  });

  it("남은 횟수와 재시도 시간을 알려준다", () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(3, 1_000, clock.now);
    expect(limiter.check("ip").remaining).toBe(2);
    clock.advance(400);
    const r = limiter.check("ip");
    expect(r.remaining).toBe(1);
    expect(r.retryAfterMs).toBe(600);
  });

  it("윈도가 지나면 다시 허용", () => {
    const clock = fakeClock();
    const limiter = new RateLimiter(1, 1_000, clock.now);
    expect(limiter.check("ip").allowed).toBe(true);
    expect(limiter.check("ip").allowed).toBe(false);
    clock.advance(1_000);
    expect(limiter.check("ip").allowed).toBe(true);
  });

  it("키(IP)마다 따로 센다", () => {
    const limiter = new RateLimiter(1, 1_000, () => 0);
    expect(limiter.check("a").allowed).toBe(true);
    expect(limiter.check("b").allowed).toBe(true);
    expect(limiter.check("a").allowed).toBe(false);
  });
});
