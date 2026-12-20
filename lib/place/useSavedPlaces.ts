"use client";
/**
 * 최근 검색·즐겨찾기를 localStorage 에 두고 화면과 맞춘다 (lib/place/savedPlaces.ts 의 규칙을 씀).
 * - 서버 렌더 때는 빈 목록, 브라우저에서 저장된 목록으로 바뀐다.
 * - 다른 탭(또는 홈 화면에 설치한 앱)에서 바꾸면 storage 이벤트로 따라간다.
 * - localStorage 가 막혀 있으면 이번 화면 동안만 메모리에 둔다(앱은 그대로 동작).
 */
import { useCallback, useSyncExternalStore } from "react";
import type { Place } from "@/lib/shared/types";
import {
  SAVED_PLACES,
  addRecent,
  moveFavorite,
  parseFavorites,
  parseRecent,
  removePlace,
  renameFavorite,
  toggleFavorite,
  type FavoritePlace,
} from "@/lib/place/savedPlaces";

export interface SavedPlacesSnapshot {
  recent: Place[];
  favorites: FavoritePlace[];
}

const EMPTY: SavedPlacesSnapshot = { recent: [], favorites: [] };

/** localStorage 를 못 쓸 때 대신 쓰는 메모리. 한 번이라도 쓰기에 실패하면 그 뒤로는 메모리를 본다 */
const memory = new Map<string, string>();
let useMemory = false;

function storage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

function readRaw(key: string): string | null {
  if (!useMemory) {
    try {
      const s = storage();
      if (s) return s.getItem(key);
    } catch {
      // 막혀 있으면 메모리
    }
  }
  return memory.get(key) ?? null;
}

function writeRaw(key: string, value: string) {
  memory.set(key, value);
  if (useMemory) return;
  try {
    const s = storage();
    if (!s) throw new Error("no storage");
    s.setItem(key, value);
  } catch {
    // 사생활 모드·용량 초과: 이번 화면 동안은 메모리로
    if (!useMemory) {
      useMemory = true;
      // 다른 목록은 다른 탭에서 바뀌었을 수 있으니 읽을 수 있으면 저장소 값으로 새로 고친다 (못 읽으면 메모리 값 그대로)
      for (const k of [SAVED_PLACES.recentKey, SAVED_PLACES.favoriteKey]) {
        if (k === key) continue;
        try {
          const s = storage();
          if (!s) continue;
          const v = s.getItem(k);
          if (v != null) memory.set(k, v);
          else memory.delete(k);
        } catch {
          // 읽기도 막혔으면 메모리 값 그대로
        }
      }
    }
  }
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === SAVED_PLACES.recentKey || e.key === SAVED_PLACES.favoriteKey) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

// 저장된 글자가 그대로면 같은 객체를 돌려준다 (useSyncExternalStore 가 다시 그리지 않게)
let cache: { recentRaw: string | null; favRaw: string | null; snap: SavedPlacesSnapshot } | null = null;

function getSnapshot(): SavedPlacesSnapshot {
  const recentRaw = readRaw(SAVED_PLACES.recentKey);
  const favRaw = readRaw(SAVED_PLACES.favoriteKey);
  if (cache && cache.recentRaw === recentRaw && cache.favRaw === favRaw) return cache.snap;
  const snap = { recent: parseRecent(recentRaw), favorites: parseFavorites(favRaw) };
  cache = { recentRaw, favRaw, snap };
  return snap;
}

const getServerSnapshot = () => EMPTY;

function saveRecent(next: Place[]) {
  writeRaw(SAVED_PLACES.recentKey, JSON.stringify(next));
  emit();
}

function saveFavorites(next: FavoritePlace[]) {
  writeRaw(SAVED_PLACES.favoriteKey, JSON.stringify(next));
  emit();
}

export function useSavedPlaces() {
  const snap = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const rememberRecent = useCallback((p: Place) => saveRecent(addRecent(getSnapshot().recent, p)), []);
  const forgetRecent = useCallback((p: Place) => saveRecent(removePlace(getSnapshot().recent, p)), []);
  const clearRecent = useCallback(() => saveRecent([]), []);
  const toggle = useCallback((p: Place) => saveFavorites(toggleFavorite(getSnapshot().favorites, p)), []);
  const rename = useCallback(
    (p: Place, alias: string) => saveFavorites(renameFavorite(getSnapshot().favorites, p, alias)),
    [],
  );
  const removeFavorite = useCallback((p: Place) => saveFavorites(removePlace(getSnapshot().favorites, p)), []);
  const reorderFavorite = useCallback(
    (from: number, to: number) => saveFavorites(moveFavorite(getSnapshot().favorites, from, to)),
    [],
  );

  return {
    recent: snap.recent,
    favorites: snap.favorites,
    rememberRecent,
    forgetRecent,
    clearRecent,
    toggleFavorite: toggle,
    renameFavorite: rename,
    removeFavorite,
    reorderFavorite,
  };
}

export type SavedPlaces = ReturnType<typeof useSavedPlaces>;
