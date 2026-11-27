/** 주유소 들르는 길 확인용 짧은 경로 (서버 전용). 경로 비교와 같은 공급사·같은 기본 옵션으로 묻는다. */
import "server-only";
import { STATION_DETOUR } from "@/lib/config";
import type { DetourProbe } from "@/lib/detour";
import { normalizeNaver, normalizeTmap } from "@/lib/normalize";
import { fetchNaverDirections } from "@/lib/providers/naver";
import { fetchTmapRoute } from "@/lib/providers/tmap";

export const probeDetour: DetourProbe = async (provider, a, via, b, signal) => {
  if (provider === "tmap") {
    return normalizeTmap(await fetchTmapRoute(a, b, STATION_DETOUR.tmapSearchOption, signal, [via]), "recommend").distanceM;
  }
  const [r] = normalizeNaver(await fetchNaverDirections(a, b, [STATION_DETOUR.naverOption], signal, [via]));
  if (!r) throw new Error("네이버 응답에 경로가 없습니다.");
  return r.distanceM;
};
