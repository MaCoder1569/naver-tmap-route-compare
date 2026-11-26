/**
 * 경로 옵션 버튼 ↔ 네이버 `option` / TMAP `searchOption` 매핑의 **유일한 출처** (DESIGN 3.5).
 * 한쪽에만 있는 옵션은 다른 쪽 값을 비워 둔다. 버튼 줄("같이 비교"/"네이버"/"TMAP")은 이 목록에서 만든다.
 */
import type { Provider } from "@/lib/types";

export type RouteOptionId = "recommend" | "free" | "fast" | "comfort" | "highway" | "shortest";

export interface RouteOptionDef {
  id: RouteOptionId;
  /** 버튼 문구 — API 문서의 옵션 이름을 따른다 */
  label: string;
  /** 네이버 Directions 5 option 코드 */
  naver?: string;
  /** TMAP searchOption 값 */
  tmap?: string;
  /** 두 회사 옵션의 의미가 같은지 실제 경로로 확인했는지 */
  verified: boolean;
  note?: string;
}

/**
 * 2026-11-26 API 기준으로 정리 (사용자가 두 API 옵션 목록에서 직접 고름):
 * - 같이 비교: 추천(traoptimal / 0) · 무료(traavoidtoll / 1) · 빠른길(trafast / 2 최소시간)
 * - 네이버: 편한길(tracomfort)
 * - TMAP: 고속도로우선(4) · 최단거리(10)
 * 넣지 않은 것: 네이버 traavoidcaronly, TMAP 3 초보 · 12 이륜차 · 19 어린이보호구역 회피.
 */
export const ROUTE_OPTIONS: readonly RouteOptionDef[] = [
  { id: "recommend", label: "추천", naver: "traoptimal", tmap: "0", verified: true },
  { id: "free", label: "무료", naver: "traavoidtoll", tmap: "1", verified: true },
  { id: "fast", label: "빠른길", naver: "trafast", tmap: "2", verified: true },
  { id: "comfort", label: "편한길", naver: "tracomfort", verified: true },
  { id: "highway", label: "고속도로우선", tmap: "4", verified: true },
  { id: "shortest", label: "최단거리", tmap: "10", verified: true },
];

/**
 * 첫 요청에서 네이버를 한 번에 묶어 받아 두는 옵션 (CLAUDE.md 비용 제어).
 * 한 요청에 3개까지라 같이 비교 3개를 받아 두고, 편한길은 처음 누를 때 한 번 더 부른다.
 */
export const NAVER_PREFETCH_OPTIONS: readonly RouteOptionId[] = ["recommend", "free", "fast"];

/** 네이버 한 요청에 묶을 수 있는 옵션 수 (3개까지 실제 확인, 2026-11-25) */
export const NAVER_MAX_OPTIONS_PER_REQUEST = 3;

export const DEFAULT_OPTION: RouteOptionId = "recommend";

const byId = new Map(ROUTE_OPTIONS.map((o) => [o.id, o]));

export function isRouteOptionId(value: unknown): value is RouteOptionId {
  return typeof value === "string" && byId.has(value as RouteOptionId);
}

export function getRouteOption(id: RouteOptionId): RouteOptionDef {
  const def = byId.get(id);
  if (!def) throw new Error(`알 수 없는 경로 옵션: ${id}`);
  return def;
}

export function providersOf(def: RouteOptionDef): Provider[] {
  return [def.naver ? "naver" : null, def.tmap ? "tmap" : null].filter((p): p is Provider => p !== null);
}

export type OptionScope = "both" | Provider;

export function scopeOf(def: RouteOptionDef): OptionScope {
  const ps = providersOf(def);
  return ps.length === 2 ? "both" : ps[0];
}

/** 버튼 줄: 같이 비교 / 네이버 / TMAP */
export function groupOptionsByScope(options: readonly RouteOptionDef[] = ROUTE_OPTIONS): Record<OptionScope, RouteOptionDef[]> {
  const groups: Record<OptionScope, RouteOptionDef[]> = { both: [], naver: [], tmap: [] };
  for (const def of options) groups[scopeOf(def)].push(def);
  return groups;
}

/** 네이버 option 코드 → 옵션 id */
export function optionIdFromNaverCode(code: string): RouteOptionId | undefined {
  return ROUTE_OPTIONS.find((o) => o.naver === code)?.id;
}
