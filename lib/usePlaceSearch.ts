"use client";
/** 검색어 → /api/places 자동완성 (디바운스, 이전 요청 취소). */
import { useEffect, useState } from "react";
import { PLACE_SEARCH } from "@/lib/config";
import type { Place } from "@/lib/types";

export type PlaceFetcher = (query: string, signal: AbortSignal) => Promise<Place[]>;

export const fetchPlaces: PlaceFetcher = async (query, signal) => {
  const res = await fetch(`/api/places?q=${encodeURIComponent(query)}`, { signal });
  const body = (await res.json()) as { places?: Place[]; error?: string };
  if (!res.ok) throw new Error(body.error ?? "장소 검색에 실패했어요.");
  return body.places ?? [];
};

export interface PlaceSearchState {
  results: Place[];
  loading: boolean;
  error: string | null;
  /** 검색어가 충분히 길어 검색을 했는지 */
  searched: boolean;
}

/**
 * 받은 결과를 잠깐 둔다: 글자를 지웠다 다시 쓰거나 입력칸을 다시 눌러도 서버를 다시 부르지 않게.
 * 호출 함수별로 따로 둔다 (테스트에서 함수를 바꿔 끼우므로).
 */
const CACHE_MS = 60_000;
const MAX_CACHED = 50;
const caches = new WeakMap<PlaceFetcher, Map<string, { results: Place[]; at: number }>>();
function cacheOf(fetcher: PlaceFetcher) {
  let c = caches.get(fetcher);
  if (!c) caches.set(fetcher, (c = new Map()));
  return c;
}
function cached(fetcher: PlaceFetcher, q: string): Place[] | undefined {
  const hit = cacheOf(fetcher).get(q);
  return hit && Date.now() - hit.at < CACHE_MS ? hit.results : undefined;
}

const IDLE: PlaceSearchState = { results: [], loading: false, error: null, searched: false };

/** 결과가 어떤 검색어에서 나왔는지 함께 둔다 (검색어가 바뀌면 이전 결과를 보여주지 않기 위해) */
interface Stored extends PlaceSearchState {
  query: string;
}

export function usePlaceSearch(query: string | null, fetcher: PlaceFetcher = fetchPlaces): PlaceSearchState {
  const [state, setState] = useState<Stored>({ ...IDLE, query: "" });
  const q = (query ?? "").trim();
  const enabled = q.length >= PLACE_SEARCH.minQueryLength;

  useEffect(() => {
    if (!enabled || cached(fetcher, q)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetcher(q, controller.signal)
        .then((results) => {
          const c = cacheOf(fetcher);
          c.set(q, { results, at: Date.now() });
          if (c.size > MAX_CACHED) c.delete(c.keys().next().value!);
          setState({ query: q, results, loading: false, error: null, searched: true });
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          setState({ query: q, results: [], loading: false, error: e instanceof Error ? e.message : String(e), searched: true });
        });
    }, PLACE_SEARCH.debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, enabled, fetcher]);

  if (!enabled) return IDLE;
  // 화면에는 캐시 시간이 지난 결과도 보여 준다 (검색어가 그대로면 다시 부를 계기가 없으므로).
  // 시간이 지났으면 다음에 이 검색어로 돌아올 때 effect 가 다시 부른다.
  const hit = cacheOf(fetcher).get(q);
  if (hit && state.query !== q) return { results: hit.results, loading: false, error: null, searched: true };
  // 지금 검색어의 결과가 아직 없으면 (디바운스·요청 중) 이전 결과 대신 불러오는 중
  if (state.query !== q) return { ...IDLE, loading: true };
  return { results: state.results, loading: state.loading, error: state.error, searched: state.searched };
}
