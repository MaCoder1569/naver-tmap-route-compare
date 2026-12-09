/** CCTV 화면 쪽 표시 규칙 */
import { distance } from "@turf/turf";
import { routeLocator } from "@/lib/shared/geo";
import type { Cctv, LngLat, RouteResult } from "@/lib/shared/types";

export const CCTV_SOURCE = "국가교통정보센터";
export const CCTV_DELAY_NOTE = "실시간이 아니며 수 초~수십 초 늦을 수 있어요";
export const ROAD_TYPE_LABEL: Record<Cctv["roadType"], string> = { ex: "고속도로", its: "국도" };

export type CctvMedia = "hls" | "video" | "image";

/** 재생 방식: HLS(m3u8) / 동영상 파일 / 사진. ITS cctvformat 값은 실제 응답 확인 전이라 주소 확장자도 함께 본다 */
export function mediaOf(c: Pick<Cctv, "streamUrl" | "format">): CctvMedia {
  const f = c.format.toLowerCase();
  const path = c.streamUrl.split("?")[0].toLowerCase();
  if (f.includes("hls") || path.endsWith(".m3u8")) return "hls";
  if (/(jpe?g|png|gif|image|still)/.test(f) || /\.(jpe?g|png|gif)$/.test(path)) return "image";
  return "video";
}

/** http 주소는 https 페이지에서 막히므로(mixed content) 재생할 수 없다고 본다 */
export function isPlayableUrl(url: string): boolean {
  return /^https:\/\//i.test(url);
}

/**
 * 지도에 띄울 CCTV 고르기 (2026-12-09 사용자: 네이버지도 앱처럼 듬성듬성, 막히는 구간은 전부).
 * - 경로가 서행·정체(노랑·빨강)인 구간의 CCTV 는 모두 띄운다. 두 경로 중 한쪽이라도 막히면 막힌 것으로 본다.
 * - 나머지는 화면에서 minGapPx 이상 떨어진 것만 출발지부터 차례로 남긴다 → 확대하면 더 많이, 축소하면 더 적게.
 * - 고른(선택한) CCTV 는 늘 띄운다. 시트의 이전·다음도 이 목록(지도에 보이는 것)만 넘긴다 (사용자 12/09).
 */
export const CCTV_THIN = {
  minGapPx: 40,
  /** 막힌 구간 판정: CCTV 와 경로 사이 이 거리 안에서 가장 가까운 선분을 본다 (서버 판정 거리와 같게) */
  matchWithinM: 100,
} as const;

/** 막히는(서행·정체) 구간 가까이 있는 CCTV id */
export function congestedCctvIds(cctvs: Cctv[], routes: Pick<RouteResult, "provider" | "path" | "traffic">[]): Set<string> {
  const out = new Set<string>();
  for (const r of routes) {
    const jams = (r.traffic ?? []).filter((t) => t.level !== "smooth");
    if (jams.length === 0 || r.path.length < 2) continue;
    const locate = routeLocator(r.path, CCTV_THIN.matchWithinM);
    // 꼭짓점 위 CCTV 는 앞뒤 어느 선분으로도 잡힐 수 있어 선분 번호 대신 출발지부터 거리로 비교한다
    const startAlong = [0];
    for (let i = 0; i < r.path.length - 1; i++) startAlong.push(startAlong[i] + distance(r.path[i], r.path[i + 1], { units: "meters" }));
    const ranges = jams.map((t) => [startAlong[t.from] ?? Infinity, startAlong[t.to] ?? Infinity] as const);
    for (const c of cctvs) {
      if (out.has(c.id) || !c.providers.includes(r.provider)) continue;
      const pos = locate(c.position);
      if (!pos || pos.distFromRouteM > CCTV_THIN.matchWithinM) continue;
      if (ranges.some(([a, b]) => pos.distAlongRouteM >= a - 1 && pos.distAlongRouteM <= b + 1)) out.add(c.id);
    }
  }
  return out;
}

/** 이 줌에서 화면 1px 이 몇 m 인지 (웹 메르카토르, 256px 타일) */
export function metersPerPixel(zoom: number, lat: number): number {
  return (156_543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
}

/** 지도에 띄울 CCTV (cctvs 의 순서 유지) */
export function visibleCctvs(
  cctvs: Cctv[],
  opts: { zoom: number; congested: Set<string>; selectedId?: string | null; minGapPx?: number },
): Cctv[] {
  const gapPx = opts.minGapPx ?? CCTV_THIN.minGapPx;
  const keep = new Set<string>();
  const kept: LngLat[] = [];
  const always = (c: Cctv) => opts.congested.has(c.id) || c.id === opts.selectedId;
  for (const c of cctvs) {
    if (!always(c)) continue;
    keep.add(c.id);
    kept.push(c.position);
  }
  for (const c of cctvs) {
    if (keep.has(c.id)) continue;
    const gapM = gapPx * metersPerPixel(opts.zoom, c.position[1]);
    if (kept.every((p) => distance(p, c.position, { units: "meters" }) >= gapM)) {
      keep.add(c.id);
      kept.push(c.position);
    }
  }
  return cctvs.filter((c) => keep.has(c.id));
}
