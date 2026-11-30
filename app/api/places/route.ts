import { isFixtureMode } from "@/lib/server/env";
import { createPlaceService } from "@/lib/place/placeService";
import { fixtureTmapPois } from "@/lib/server/providers/fixtures";
import { fetchTmapPois } from "@/lib/server/providers/tmapPois";
import { RateLimiter, clientIp } from "@/lib/server/rateLimit";

const searchPlaces = createPlaceService(isFixtureMode() ? () => fixtureTmapPois() : fetchTmapPois);
// 자동완성은 타이핑마다 부르므로 경로 비교보다 넉넉하게
const limiter = new RateLimiter(60, 60_000);

export async function GET(request: Request) {
  const limit = limiter.check(clientIp(request));
  if (!limit.allowed) {
    return Response.json(
      { error: "요청이 너무 많습니다. 잠시 후 다시 시도해 주세요." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(limit.retryAfterMs / 1000)) } },
    );
  }
  const q = new URL(request.url).searchParams.get("q");
  try {
    return Response.json({ places: await searchPlaces(q) });
  } catch (e) {
    const message = e instanceof Error ? e.message : "장소 검색에 실패했습니다.";
    return Response.json({ places: [], error: message }, { status: 502 });
  }
}
