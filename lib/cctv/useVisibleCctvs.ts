"use client";
/**
 * 지도에 띄울 CCTV (visibleCctvs) 를 줌에 맞춰 고른다. 지도 아이콘과 시트의 이전·다음이 같은 목록을 쓴다
 * (2026-12-09 사용자: "지도에 보이는 그대로 다음 이전으로").
 */
import { useEffect, useMemo, useState } from "react";
import type { MapAdapter } from "@/components/map/MapAdapter";
import { congestedCctvIds, visibleCctvs } from "@/lib/cctv/cctvView";
import type { Cctv, RouteResult } from "@/lib/shared/types";

export function useVisibleCctvs(
  adapter: MapAdapter | null,
  cctvs: Cctv[] | undefined,
  routes: Pick<RouteResult, "provider" | "path" | "traffic">[],
  selectedId: string | null,
): Cctv[] | undefined {
  // 소수 줌(GL)에서 자주 다시 고르지 않게 정수로 반올림. 지도가 바뀌면(네이버 → 간이 지도) 이전 지도의 줌은 버린다
  const [seen, setSeen] = useState<{ adapter: MapAdapter; zoom: number } | null>(null);
  useEffect(() => {
    if (!adapter) return;
    return adapter.onZoomChange((z) => setSeen({ adapter, zoom: Math.round(z) }));
  }, [adapter]);
  const congested = useMemo(() => (cctvs ? congestedCctvIds(cctvs, routes) : new Set<string>()), [cctvs, routes]);
  return useMemo(() => {
    if (!cctvs || !adapter) return cctvs;
    // 줌 이벤트 전에는 지금 줌을 읽는다 (지도를 경로에 맞춘 뒤 CCTV 를 켠다)
    const z = seen?.adapter === adapter ? seen.zoom : Math.round(adapter.getZoom());
    // GL 지도 줌은 512px 타일 기준이라 256px 기준으로 바꿔 px 간격을 맞춘다 (2026-12-09 Codex 리뷰)
    return visibleCctvs(cctvs, { zoom: z + (adapter.zoomOffset ?? 0), congested, selectedId });
  }, [adapter, cctvs, seen, congested, selectedId]);
}
