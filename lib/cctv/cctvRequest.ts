/** /api/cctv 요청 본문 검증: { routes: [{ provider, path, jams? }] } */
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
      const path = parsePath((r as { path?: unknown }).path);
      return { provider, path, jams: parseJams((r as { jams?: unknown }).jams, path.length) };
    }),
  };
}

/** 서행·정체 구간 [시작, 끝] 꼭짓점 번호. 없으면 빈 배열(모두 안 막힘으로 본다) */
function parseJams(raw: unknown, pathLength: number): [number, number][] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 5_000) throw new BadRequestError("jams 형식이 올바르지 않습니다.");
  return raw.map((j: unknown) => {
    if (!Array.isArray(j) || j.length !== 2) throw new BadRequestError("jams 형식이 올바르지 않습니다.");
    const [from, to] = j;
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from || to >= pathLength) {
      throw new BadRequestError("jams 범위가 올바르지 않습니다.");
    }
    return [from, to] as [number, number];
  });
}
