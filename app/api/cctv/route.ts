import { CCTV_FEATURE } from "@/lib/shared/config";
import { MissingEnvError } from "@/lib/server/env";
import { fetchItsCctv } from "@/lib/server/providers/its";
import { RateLimiter, clientIp } from "@/lib/server/rateLimit";
import { BadRequestError } from "@/lib/route/routeRequest";
import { parseCctvRequest } from "@/lib/cctv/cctvRequest";
import { createCctvService } from "@/lib/cctv/cctvService";

// 늦어도 startDeadlineMs + timeoutMs(약 28초) 안에 끝난다. 그 전에 함수가 끊기지 않게
export const maxDuration = 30;

// 키가 없을 때 가짜 결과를 만들지 않는다 (픽스처도 실제 응답을 받은 뒤에만)
const findCctvs = createCctvService(fetchItsCctv);
// CCTV 는 지도 오른쪽 위 버튼을 켰을 때만 부른다
const limiter = new RateLimiter(10, 60_000);

export async function POST(request: Request) {
  // CCTV 기능을 꺼 둔 동안은 ITS 를 부르지 않는다 (CCTV_FEATURE, 2026-12-18)
  if (!CCTV_FEATURE.enabled) return Response.json({ error: "CCTV 기능을 꺼 두었어요." }, { status: 404 });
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
    const data = await findCctvs(parseCctvRequest(body));
    return Response.json(data, { headers: { "Server-Timing": `api;dur=${Math.round(performance.now() - started)}` } });
  } catch (e) {
    if (e instanceof BadRequestError) return Response.json({ error: e.message }, { status: 400 });
    if (e instanceof MissingEnvError) return Response.json({ error: "CCTV 서비스 키가 아직 설정되지 않았어요." }, { status: 503 });
    const message = e instanceof Error ? e.message : "CCTV 를 불러오지 못했습니다.";
    return Response.json({ error: message }, { status: 502 });
  }
}
