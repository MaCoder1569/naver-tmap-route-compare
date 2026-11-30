/** 전국 평균가 서비스 인스턴스와 오피넷 연결 확인 (서버 전용). */
import "server-only";
import { createAvgPriceService } from "@/lib/price/avgPriceService";
import { isFixtureMode } from "@/lib/server/env";
import { fetchOpinetAvgAll } from "@/lib/server/providers/opinet";
import { fixtureOpinetAvgAll } from "@/lib/server/providers/fixtures";
import { PROVIDER_TIMEOUT_MS } from "@/lib/shared/config";
import { normalizeOpinetAvg } from "@/lib/server/normalize";
import { withTimeout } from "@/lib/route/routeService";
import { opinetCounter } from "@/lib/station/stationService";

export const nationalAvg = createAvgPriceService(isFixtureMode() ? () => fixtureOpinetAvgAll() : fetchOpinetAvgAll);

/**
 * 오피넷이 응답하는지. 평균가 캐시(1시간)는 쓰지 않고 새로 한 번 불러 본다: 캐시가 남아 있으면
 * 그 뒤에 키가 막혀도 "살아 있음"으로 잘못 볼 수 있어서 (#30 리뷰). 주유소가 모두 빈 목록일 때만 부르므로 호출은 드물다.
 */
export async function isOpinetUp(): Promise<boolean> {
  if (isFixtureMode()) return true;
  if (opinetCounter.remaining() <= 0) return false;
  opinetCounter.take(1);
  try {
    normalizeOpinetAvg(await withTimeout((s) => fetchOpinetAvgAll(s), PROVIDER_TIMEOUT_MS));
    return true;
  } catch {
    return false;
  }
}
