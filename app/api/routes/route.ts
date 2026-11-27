import { RATE_LIMIT } from "@/lib/config";
import { isFixtureMode } from "@/lib/env";
import { fixtureNaverDirections, fixtureTmapRoute } from "@/lib/providers/fixtures";
import { fetchNaverDirections } from "@/lib/providers/naver";
import { fetchTmapRoute } from "@/lib/providers/tmap";
import { RateLimiter, clientIp } from "@/lib/rateLimit";
import { BadRequestError, parseRouteRequest } from "@/lib/routeRequest";
import { createRouteService } from "@/lib/routeService";

// 서버 인스턴스 단위로 캐시·레이트리밋을 공유한다.
const getRoutes = createRouteService(
  isFixtureMode()
    ? {
        naver: (_o, _d, codes) => fixtureNaverDirections(codes),
        tmap: (_o, _d, searchOption) => fixtureTmapRoute(searchOption),
      }
    : { naver: fetchNaverDirections, tmap: fetchTmapRoute },
);
const limiter = new RateLimiter(RATE_LIMIT.routesMaxRequests);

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
    const req = parseRouteRequest(body);
    const started = performance.now();
    const data = await getRoutes(req);
    // 브라우저 개발자 도구(Network → Timing)에서 서버가 외부 API를 기다린 시간을 볼 수 있게
    return Response.json(data, { headers: { "Server-Timing": `api;dur=${Math.round(performance.now() - started)}` } });
  } catch (e) {
    if (e instanceof BadRequestError) return Response.json({ error: e.message }, { status: 400 });
    const message = e instanceof Error ? e.message : "경로를 불러오지 못했습니다.";
    return Response.json({ error: message }, { status: 502 });
  }
}
