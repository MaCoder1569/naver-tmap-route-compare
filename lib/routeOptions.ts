/**
 * 경로 옵션 버튼 ↔ 네이버 `option` / TMAP `searchOption` 매핑의 **유일한 출처** (DESIGN 3.5).
 * 한쪽에만 있는 옵션은 다른 쪽 값을 비워 둔다. 버튼 줄("같이 비교"/"네이버"/"TMAP")은 이 목록에서 만든다.
 */
import type { Provider } from "@/lib/types";

export type RouteOptionId = "recommend" | "free" | "bigRoad" | "fast" | "highway" | "shortest";

export interface RouteOptionDef {
  id: RouteOptionId;
  /** 버튼 문구 — 각 앱 화면의 옵션 이름을 따른다 */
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
 * 2026-11-26 앱 기준으로 정리 (사용자 요청):
 * - 네이버지도 앱: 추천 · 큰길우선 · 거리우선 · 무료우선
 * - TMAP 앱: 추천 · 시간 · 고속도로 · 거리 · 무료
 * 두 앱에 다 있고 두 API에도 있는 것만 "같이 비교"(추천·무료).
 * 네이버 API(Directions 5)에는 거리 옵션이 없어 "거리"는 TMAP 줄에만 있다.
 * 네이버 API의 trafast(실시간 빠른 길)·traavoidcaronly(자동차 전용 도로 회피)는 앱에 없는 옵션이라 쓰지 않는다.
 */
export const ROUTE_OPTIONS: readonly RouteOptionDef[] = [
  { id: "recommend", label: "추천", naver: "traoptimal", tmap: "0", verified: true },
  { id: "free", label: "무료", naver: "traavoidtoll", tmap: "1", verified: true },
  {
    id: "bigRoad",
    label: "큰길",
    naver: "tracomfort",
    verified: false,
    note: "API 이름은 '실시간 편한 길'. 앱의 '큰길우선'과 결과가 다를 수 있음(2026-11-25 서울역→강남역: 앱 39분·11km, API 46분·15.8km)",
  },
  { id: "fast", label: "시간", tmap: "2", verified: true },
  { id: "highway", label: "고속도로", tmap: "4", verified: true },
  { id: "shortest", label: "거리", tmap: "10", verified: true },
];

/** 첫 요청에서 네이버를 한 번에 묶어 받아 두는 옵션 (CLAUDE.md 비용 제어) — 네이버 옵션 전부라 추가 호출이 없다 */
export const NAVER_PREFETCH_OPTIONS: readonly RouteOptionId[] = ["recommend", "free", "bigRoad"];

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
