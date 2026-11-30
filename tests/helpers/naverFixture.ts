import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NAVER_PREFETCH_OPTIONS, getRouteOption } from "@/lib/route/routeOptions";

const FILES = ["naver/seoul-gangnam_default3.json", "naver/seoul-gangnam_comfort-avoidcaronly.json"];

/**
 * 실제로 저장한 두 네이버 응답(같은 시각 서울역→강남역)에서 첫 묶음 호출 옵션만 골라
 * 한 응답 형태로 합친다 (지금은 traoptimal:traavoidtoll:trafast).
 */
export function naverPrefetchFixture(): { code: number; message: string; route: Record<string, unknown> } {
  const codes = NAVER_PREFETCH_OPTIONS.map((id) => getRouteOption(id).naver!);
  const route: Record<string, unknown> = {};
  for (const f of FILES) {
    const data = JSON.parse(readFileSync(resolve("fixtures", f), "utf8")) as { route: Record<string, unknown> };
    for (const [code, v] of Object.entries(data.route)) if (codes.includes(code)) route[code] = v;
  }
  return { code: 0, message: "fixture", route };
}
