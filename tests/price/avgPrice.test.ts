import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AVG_RETRY_AFTER_MS, createAvgPriceService } from "@/lib/price/avgPriceService";
import { CACHE_TTL_MS } from "@/lib/shared/config";
import { normalizeOpinetAvg } from "@/lib/server/normalize";
import { DailyBudgetError, DailyCounter } from "@/lib/station/stationService";

const raw = JSON.parse(readFileSync(resolve("fixtures/opinet/avgAllPrice.json"), "utf8"));

describe("normalizeOpinetAvg", () => {
  it("실제 응답에서 앱 유종의 전국 평균가와 전일 대비를 꺼낸다", () => {
    const avg = normalizeOpinetAvg(raw);
    expect(avg.date).toBe("2026-11-26");
    expect(avg.prices.diesel).toEqual({ price: 1841.02, diff: 0.03 });
    expect(avg.prices.gasoline).toEqual({ price: 1853.76, diff: -0.15 });
    expect(avg.prices.lpg?.price).toBe(1178.08);
    expect(avg.prices.premium?.price).toBe(2341.34);
    expect(Object.keys(avg.prices)).toHaveLength(4); // 실내등유는 버림
  });

  it("형식이 다르면 오류", () => {
    expect(() => normalizeOpinetAvg({})).toThrow();
    expect(() => normalizeOpinetAvg({ RESULT: { OIL: [] } })).toThrow();
  });
});

describe("전국 평균가 서비스", () => {
  it("1시간 동안은 다시 부르지 않는다", async () => {
    let t = 0;
    const provider = vi.fn(async () => raw);
    const avg = createAvgPriceService(provider, { now: () => t, counter: new DailyCounter(10, () => t) });
    await Promise.all([avg(), avg()]);
    await avg();
    expect(provider).toHaveBeenCalledTimes(1);
    t += CACHE_TTL_MS.avgPrice + 1;
    await avg();
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it("실패하면 5분 동안은 바로 실패를 돌려주고 다시 부르지 않는다", async () => {
    let t = 0;
    const provider = vi.fn(async () => {
      throw new Error("오피넷 오류");
    });
    const avg = createAvgPriceService(provider, { now: () => t, counter: new DailyCounter(10, () => t) });
    await expect(avg()).rejects.toThrow("오피넷 오류");
    await expect(avg()).rejects.toThrow("오피넷 오류");
    expect(provider).toHaveBeenCalledTimes(1);
    t += AVG_RETRY_AFTER_MS + 1;
    await expect(avg()).rejects.toThrow();
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it("하루 예산이 다 찼으면 부르지 않는다", async () => {
    const provider = vi.fn(async () => raw);
    const counter = new DailyCounter(1);
    counter.take(1);
    await expect(createAvgPriceService(provider, { counter })()).rejects.toBeInstanceOf(DailyBudgetError);
    expect(provider).not.toHaveBeenCalled();
  });
});
