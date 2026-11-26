/** 전국 평균가 서비스 인스턴스 (서버 전용). /api/prices 와 /api/stations(오피넷 연결 확인)가 같은 캐시를 함께 쓴다. */
import "server-only";
import { createAvgPriceService } from "@/lib/avgPriceService";
import { isFixtureMode } from "@/lib/env";
import { fetchOpinetAvgAll } from "@/lib/providers/opinet";
import { fixtureOpinetAvgAll } from "@/lib/providers/fixtures";

export const nationalAvg = createAvgPriceService(isFixtureMode() ? () => fixtureOpinetAvgAll() : fetchOpinetAvgAll);

/** 오피넷이 응답하는지: 평균가(1시간 캐시)를 받을 수 있으면 연결된 것으로 본다 */
export async function isOpinetUp(): Promise<boolean> {
  try {
    await nationalAvg();
    return true;
  } catch {
    return false;
  }
}
