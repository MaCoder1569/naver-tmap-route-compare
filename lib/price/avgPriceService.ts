/**
 * 전국 주유소 평균가 (오피넷 avgAllPrice.do). 지도 아래에 항상 보여 주는 전국 공통 값이라
 * 서버에서 1시간 캐시한다. 반경 검색과 같은 하루 예산을 쓰고, 실패해도 화면은 평균가만 빼고 그대로 동작한다.
 */
import { CACHE_TTL_MS, PROVIDER_TIMEOUT_MS } from "@/lib/shared/config";
import { TtlCache, type Clock } from "@/lib/server/cache";
import { normalizeOpinetAvg, type NationalAvgPrice } from "@/lib/server/normalize";
import { withTimeout } from "@/lib/route/routeService";
import { DailyBudgetError, opinetCounter, type DailyCounter } from "@/lib/station/stationService";

/** 실패 후 다시 부르기까지 */
export const AVG_RETRY_AFTER_MS = 5 * 60 * 1_000;

export type OpinetAvgProvider = (signal: AbortSignal) => Promise<unknown>;

export interface AvgPriceResponse extends NationalAvgPrice {
  /** 조회 시각 (ISO) */
  fetchedAt: string;
}

export function createAvgPriceService(
  provider: OpinetAvgProvider,
  opts: { counter?: DailyCounter; now?: Clock; timeoutMs?: number } = {},
) {
  const now = opts.now ?? Date.now;
  const cache = new TtlCache<AvgPriceResponse>(CACHE_TTL_MS.avgPrice, now);
  const counter = opts.counter ?? opinetCounter;
  const timeoutMs = opts.timeoutMs ?? PROVIDER_TIMEOUT_MS;
  // 실패하면 잠시 다시 부르지 않는다 (페이지를 열 때마다 실패한 호출로 예산을 쓰지 않게)
  let failed: { at: number; error: Error } | null = null;
  return async function nationalAvg(): Promise<AvgPriceResponse> {
    if (failed && now() - failed.at < AVG_RETRY_AFTER_MS) throw failed.error;
    try {
      return await cache.getOrLoad("all", async () => {
        if (counter.remaining() <= 0) throw new DailyBudgetError();
        counter.take(1);
        const avg = normalizeOpinetAvg(await withTimeout((s) => provider(s), timeoutMs));
        return { ...avg, fetchedAt: new Date(now()).toISOString() };
      });
    } catch (e) {
      failed = { at: now(), error: e instanceof Error ? e : new Error(String(e)) };
      throw failed.error;
    }
  };
}
