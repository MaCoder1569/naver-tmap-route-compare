import { CACHE_TTL_MS } from "@/lib/config";
import { createAvgPriceService } from "@/lib/avgPriceService";
import { isFixtureMode } from "@/lib/env";
import { fetchOpinetAvgAll } from "@/lib/providers/opinet";
import { fixtureOpinetAvgAll } from "@/lib/providers/fixtures";
import { DailyBudgetError } from "@/lib/stationService";

const nationalAvg = createAvgPriceService(isFixtureMode() ? () => fixtureOpinetAvgAll() : fetchOpinetAvgAll);
const maxAge = Math.floor(CACHE_TTL_MS.avgPrice / 1000);

/** 전국 평균가. 모든 사용자에게 같은 값이라 CDN 에도 캐시한다 (오피넷 호출 절약) */
export async function GET() {
  try {
    return Response.json(await nationalAvg(), {
      headers: { "Cache-Control": `public, max-age=600, s-maxage=${maxAge}, stale-while-revalidate=600` },
    });
  } catch (e) {
    const status = e instanceof DailyBudgetError ? 429 : 502;
    const message = e instanceof Error ? e.message : "평균가를 불러오지 못했습니다.";
    return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
  }
}
