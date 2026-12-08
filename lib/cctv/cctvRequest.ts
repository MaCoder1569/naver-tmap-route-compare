/** /api/cctv 요청 본문 검증: { routes: [{ provider, path }] } */
import { BadRequestError } from "@/lib/route/routeRequest";
import { parsePath } from "@/lib/station/stationRequest";
import type { CctvRequest } from "@/lib/cctv/cctvService";
import type { Provider } from "@/lib/shared/types";

export function parseCctvRequest(body: unknown): CctvRequest {
  if (typeof body !== "object" || body === null) throw new BadRequestError("요청 본문이 JSON 객체가 아닙니다.");
  const routes = (body as { routes?: unknown }).routes;
  if (!Array.isArray(routes) || routes.length < 1 || routes.length > 2) throw new BadRequestError("routes 는 1~2개여야 합니다.");
  const seen = new Set<Provider>();
  return {
    routes: routes.map((r: unknown) => {
      const provider = (r as { provider?: unknown })?.provider;
      if (provider !== "naver" && provider !== "tmap") throw new BadRequestError("provider 는 naver 또는 tmap 이어야 합니다.");
      if (seen.has(provider)) throw new BadRequestError("같은 provider 가 두 번 들어 있습니다.");
      seen.add(provider);
      return { provider, path: parsePath((r as { path?: unknown }).path) };
    }),
  };
}
