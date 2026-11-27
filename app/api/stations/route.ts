import { isFixtureMode } from "@/lib/env";
import { fetchOpinetAround } from "@/lib/providers/opinet";
import { fixtureOpinetAround } from "@/lib/providers/fixtures";
import { probeDetour } from "@/lib/providers/detour";
import { isOpinetUp } from "@/lib/nationalAvg";
import { RateLimiter, clientIp } from "@/lib/rateLimit";
import { BadRequestError } from "@/lib/routeRequest";
import { parseStationRequest } from "@/lib/stationRequest";
import { DailyBudgetError, createStationService } from "@/lib/stationService";

// 픽스처 모드는 키 없이 돌리므로 길 확인(공급사 경로 호출)을 하지 않는다
const findStations = createStationService(isFixtureMode() ? () => fixtureOpinetAround() : fetchOpinetAround, {
  isOpinetUp,
  ...(isFixtureMode() ? {} : { detour: probeDetour }),
});
// 주유소 보기는 버튼을 눌렀을 때만 부르므로 비교보다 적게
const limiter = new RateLimiter(5, 60_000);

export async function POST(request: Request) {
  const limit = limiter.check(clientIp(request));
  if (!limit.allowed) {
    return Response.json(
      { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "요청 본문이 JSON이 아닙니다." }, { status: 400 });
  }
  try {
    const started = performance.now();
    const data = await findStations(parseStationRequest(body));
    // 브라우저 개발자 도구(Network → Timing)에서 서버가 외부 API를 기다린 시간을 볼 수 있게
    return Response.json(data, { headers: { "Server-Timing": `api;dur=${Math.round(performance.now() - started)}` } });
  } catch (e) {
    if (e instanceof BadRequestError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof DailyBudgetError) return Response.json({ error: e.message }, { status: 429 });
    const message = e instanceof Error ? e.message : "주유소를 불러오지 못했습니다.";
    return Response.json({ error: message }, { status: 502 });
  }
}
