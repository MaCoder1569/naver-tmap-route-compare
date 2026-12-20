/**
 * 최근 검색·즐겨찾기 (2026-12-20 사용자): 이 기기의 이 브라우저(localStorage)에만 저장한다.
 * 저장하는 것은 사용자가 고른 장소뿐이고, 경로·주유소 결과는 저장하지 않는다(캐시 방식 규칙은 그대로).
 * 저장소가 막혀 있어도(사생활 모드·용량 초과) 오류를 내지 않고 이번 화면 동안만 메모리에 둔다.
 */
import type { Place } from "@/lib/shared/types";

export const SAVED_PLACES = {
  /** 최근 검색은 장소 하나씩, 최대 10곳 (2026-12-20 사용자) */
  recentMax: 10,
  /** 즐겨찾기는 넉넉히. 넘치면 오래된(맨 뒤) 것부터 밀려난다 */
  favoriteMax: 50,
  /** 별명 최대 글자 수 */
  aliasMax: 20,
  recentKey: "naviduo.recentPlaces.v1",
  favoriteKey: "naviduo.favoritePlaces.v1",
} as const;

/** 즐겨찾기: 장소 + 내가 부를 이름(예: "집"). 이름이 없으면 장소 이름으로 보인다 */
export interface FavoritePlace extends Place {
  alias?: string;
}

/** 같은 장소인지: TMAP 장소 id가 같으면 같은 곳 */
export const samePlace = (a: Place, b: Place) => a.id === b.id;

export const favoriteLabel = (f: FavoritePlace) => f.alias || f.name;

/** 저장할 때는 장소 필드만 남긴다 (화면에서 붙은 다른 값이 섞이지 않게) */
function slim(p: Place): Place {
  return { id: p.id, name: p.name, address: p.address, lng: p.lng, lat: p.lat };
}

/** 맨 앞에 넣고, 같은 장소는 앞으로 끌어올리고, 최대 개수를 넘으면 뒤에서 자른다 */
export function addRecent(list: Place[], place: Place, max: number = SAVED_PLACES.recentMax): Place[] {
  return [slim(place), ...list.filter((p) => !samePlace(p, place))].slice(0, max);
}

export function removePlace<T extends Place>(list: T[], place: Place): T[] {
  return list.filter((p) => !samePlace(p, place));
}

export const isFavorite = (list: FavoritePlace[], place: Place) => list.some((f) => samePlace(f, place));

/** 별 누르기: 없으면 맨 뒤에 넣고, 있으면 뺀다 */
export function toggleFavorite(
  list: FavoritePlace[],
  place: Place,
  max: number = SAVED_PLACES.favoriteMax,
): FavoritePlace[] {
  if (isFavorite(list, place)) return removePlace(list, place);
  return [...list, slim(place)].slice(-max);
}

/** 즐겨찾기 순서 바꾸기 (편집 화면 손잡이) */
export function moveFavorite(list: FavoritePlace[], from: number, to: number): FavoritePlace[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** 이름 붙이기. 빈 글자면 이름을 지워 장소 이름으로 돌아간다 */
export function renameFavorite(list: FavoritePlace[], place: Place, alias: string): FavoritePlace[] {
  const name = alias.trim().slice(0, SAVED_PLACES.aliasMax);
  return list.map((f) => {
    if (!samePlace(f, place)) return f;
    const next: FavoritePlace = slim(f);
    if (name && name !== f.name) next.alias = name;
    return next;
  });
}

function isPlace(v: unknown): v is Place {
  if (!v || typeof v !== "object") return false;
  const p = v as Record<string, unknown>;
  return (
    typeof p.id === "string" &&
    typeof p.name === "string" &&
    typeof p.address === "string" &&
    typeof p.lng === "number" &&
    typeof p.lat === "number" &&
    Number.isFinite(p.lng) &&
    Number.isFinite(p.lat)
  );
}

/** 저장된 글자 → 목록. 깨졌거나 모양이 다르면 그 항목만(전부 깨졌으면 전부) 버린다 */
export function parseRecent(raw: string | null): Place[] {
  return parseList(raw).filter(isPlace).map(slim).slice(0, SAVED_PLACES.recentMax);
}

export function parseFavorites(raw: string | null): FavoritePlace[] {
  return parseList(raw)
    .filter(isPlace)
    .map((v) => {
      const f: FavoritePlace = slim(v);
      const alias = (v as { alias?: unknown }).alias;
      if (typeof alias === "string" && alias.trim()) f.alias = alias.trim().slice(0, SAVED_PLACES.aliasMax);
      return f;
    })
    .slice(0, SAVED_PLACES.favoriteMax);
}

function parseList(raw: string | null): unknown[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
