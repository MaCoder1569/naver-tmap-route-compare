import { REVERSE_GEOCODE } from "@/lib/shared/config";
import { isFixtureMode } from "@/lib/server/env";
import { fetchTmapReverseGeocode } from "@/lib/server/providers/tmapReverse";
import { RateLimiter, clientIp } from "@/lib/server/rateLimit";
import { BadRequestError } from "@/lib/route/routeRequest";
import { createReverseService, parseReverseQuery } from "@/lib/place/reverseService";

// 픽스처 모드엔 실제 응답 픽스처가 없어 이름 없이 둔다 (화면은 "현재 위치")
const reverseGeocode = createReverseService(isFixtureMode() ? async () => null : fetchTmapReverseGeocode);
const limiter = new RateLimiter(REVERSE_GEOCODE.maxPerMinute, 60_000);

/** 현재 위치 좌표 → { place: { name, address } | null } */
export async function GET(request: Request) {
  const limit = limiter.check(clientIp(request));
  if (!limit.allowed) {
    return Response.json(
      { place: null, error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } },
    );
  }
  try {
    const { lng, lat } = parseReverseQuery(new URL(request.url).searchParams);
    return Response.json({ place: await reverseGeocode(lng, lat) });
  } catch (e) {
    const status = e instanceof BadRequestError ? 400 : 502;
    const message = e instanceof Error ? e.message : "주소를 찾지 못했습니다.";
    return Response.json({ place: null, error: message }, { status });
  }
}
