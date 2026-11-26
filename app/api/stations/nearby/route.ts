/** 주유소 보기 "주변": 한 지점 반경 5km 최저가 몇 곳 (오피넷 1회). */
import { isFixtureMode } from "@/lib/env";
import { fetchOpinetAround } from "@/lib/providers/opinet";
import { fixtureOpinetAround } from "@/lib/providers/fixtures";
import { isOpinetUp } from "@/lib/nationalAvg";
import { createNearbyService } from "@/lib/nearbyService";
import { RateLimiter, clientIp } from "@/lib/rateLimit";
import { BadRequestError } from "@/lib/routeRequest";
import { parseNearbyRequest } from "@/lib/stationRequest";
import { DailyBudgetError } from "@/lib/stationService";

const findNearby = createNearbyService(isFixtureMode() ? () => fixtureOpinetAround() : fetchOpinetAround, { isOpinetUp });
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
    return Response.json(await findNearby(parseNearbyRequest(body)));
  } catch (e) {
    if (e instanceof BadRequestError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof DailyBudgetError) return Response.json({ error: e.message }, { status: 429 });
    const message = e instanceof Error ? e.message : "주변 주유소를 불러오지 못했어요.";
    return Response.json({ error: message }, { status: 502 });
  }
}
