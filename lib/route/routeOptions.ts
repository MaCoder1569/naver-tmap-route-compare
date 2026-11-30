/**
 * 경로 옵션 버튼 ↔ 네이버 `option` / TMAP `searchOption` 매핑의 **유일한 출처** (DESIGN 3.5).
 * 한쪽에만 있는 옵션은 다른 쪽 값을 비워 둔다. 버튼 줄("같이 비교"/"네이버"/"TMAP")은 이 목록에서 만든다.
 */
import type { Provider } from "@/lib/shared/types";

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

/**
 * 지금 보여 줄 경로를 정하는 선택 (2026-11-27 사용자).
 * - `common`: 공통 옵션(추천·무료·빠른길). 한쪽 옵션이 없는 회사는 이 옵션으로 보여 준다. null 이면 그 회사는 숨김.
 * - `single`: 회사마다 켠 한쪽 옵션(네이버 편한길, TMAP 고속도로우선·최단거리). 켜져 있으면 공통 옵션보다 앞선다.
 * 예: 편한길 + 추천 → 네이버 편한길 vs TMAP 추천. 편한길을 끄면 네이버 추천 vs TMAP 추천.
 */
export interface RouteSelection {
  common: RouteOptionId | null;
  single: Partial<Record<Provider, RouteOptionId>>;
}

const PROVIDER_ORDER: readonly Provider[] = ["naver", "tmap"];

export const DEFAULT_SELECTION: RouteSelection = { common: DEFAULT_OPTION, single: {} };

/** 공통 옵션 하나로 같이 비교하는 선택 */
export function selectionOf(option: RouteOptionId): RouteSelection {
  return scopeOf(getRouteOption(option)) === "both"
    ? { common: option, single: {} }
    : { common: null, single: Object.fromEntries(providersOf(getRouteOption(option)).map((p) => [p, option])) };
}

/** 한쪽 옵션이 하나라도 켜져 있는지 */
export function hasSingleOption(sel: RouteSelection): boolean {
  return PROVIDER_ORDER.some((p) => sel.single[p] !== undefined);
}

/** 회사마다 실제로 보여 줄 옵션 (없으면 숨김) */
export function effectiveOptions(sel: RouteSelection): Partial<Record<Provider, RouteOptionId>> {
  const out: Partial<Record<Provider, RouteOptionId>> = {};
  for (const p of PROVIDER_ORDER) {
    const o = sel.single[p] ?? sel.common ?? undefined;
    if (o) out[p] = o;
  }
  return out;
}

/** 보여 주는 (공급사, 옵션) 목록. 네이버 → TMAP 순 */
export function selectedPairs(sel: RouteSelection): { provider: Provider; option: RouteOptionId }[] {
  const eff = effectiveOptions(sel);
  return PROVIDER_ORDER.filter((p) => eff[p] !== undefined).map((p) => ({ provider: p, option: eff[p]! }));
}

/** 두 회사가 서로 다른 옵션이거나 한쪽 옵션만 보고 있으면 카드에 옵션 이름을 붙인다 (같은 공통 옵션이면 뺀다) */
export function showsOptionLabel(sel: RouteSelection): boolean {
  return hasSingleOption(sel) || new Set(selectedPairs(sel).map((x) => x.option)).size > 1;
}

/** 두 회사 모두 한쪽 옵션이 켜져 있는지 (이때 공통 옵션은 아무 회사에도 쓰이지 않는다) */
export function bothSingle(sel: RouteSelection): boolean {
  return PROVIDER_ORDER.every((p) => sel.single[p] !== undefined);
}

/** 버튼이 눌린 상태인지 (공통 옵션은 실제로 보여 주는 회사가 있을 때만) */
export function isOptionOn(sel: RouteSelection, id: RouteOptionId): boolean {
  if (scopeOf(getRouteOption(id)) === "both") return sel.common === id && !bothSingle(sel);
  return providersOf(getRouteOption(id)).every((p) => sel.single[p] === id);
}

/**
 * 버튼을 눌렀을 때 다음 선택.
 * - 공통 옵션: 공통 옵션만 바꾼다. 켜 둔 한쪽 옵션은 그대로라 "네이버 편한길 vs TMAP 추천"처럼 섞어 볼 수 있다.
 * - 한쪽 옵션: 켜져 있으면 끈다(그 회사는 공통 옵션으로 돌아가고, 공통 옵션이 없으면 숨김).
 *   꺼져 있으면 그 회사에 켠다(같은 회사의 다른 한쪽 옵션은 바꿔 끼움). 다른 회사는 공통 옵션 그대로
 *   (예: 추천 중 편한길 → 네이버 편한길 vs TMAP 추천, 2026-11-27 사용자).
 * - 두 회사 모두 한쪽 옵션일 때 공통 옵션을 누르면 한쪽 옵션을 모두 끄고 두 회사를 그 옵션으로 같이 비교한다.
 *   한쪽 옵션이 하나만 켜져 있으면 그 회사는 그대로, 다른 회사만 누른 공통 옵션으로 (2026-11-27 사용자).
 * - 이미 눌린 공통 옵션을 다시 누르면 켜 둔 한쪽 옵션을 모두 끄고 두 회사를 그 옵션으로 같이 비교한다
 *   (예: 추천 + 편한길에서 추천 → 네이버 추천 vs TMAP 추천, 2026-11-27 사용자).
 * - 아무것도 안 보이게 되면 기본(추천 같이 비교)으로.
 */
export function toggleOption(sel: RouteSelection, id: RouteOptionId): RouteSelection {
  const def = getRouteOption(id);
  if (scopeOf(def) === "both") {
    // 이미 눌린 공통 옵션을 다시 누르면 한쪽 옵션을 모두 끄고 두 회사를 그 옵션으로 (2026-11-27 사용자)
    const clear = bothSingle(sel) || isOptionOn(sel, id);
    return { common: id, single: clear ? {} : { ...sel.single } };
  }
  const p = providersOf(def)[0];
  let next: RouteSelection;
  if (sel.single[p] === id) {
    const single = { ...sel.single };
    delete single[p];
    next = { common: sel.common, single };
  } else {
    next = { common: sel.common, single: { ...sel.single, [p]: id } };
  }
  return selectedPairs(next).length === 0 ? DEFAULT_SELECTION : next;
}
