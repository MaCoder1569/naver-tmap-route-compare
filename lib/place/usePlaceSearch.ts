"use client";
/** 검색어 → /api/places 자동완성 (디바운스, 이전 요청 취소). */
import { useEffect, useRef, useState } from "react";
import { PLACE_SEARCH } from "@/lib/shared/config";
import type { Place } from "@/lib/shared/types";

export type PlaceFetcher = (query: string, signal: AbortSignal) => Promise<Place[]>;

export const fetchPlaces: PlaceFetcher = async (query, signal) => {
  const res = await fetch(`/api/places?q=${encodeURIComponent(query)}`, { signal });
  // 서버가 JSON 이 아닌 오류 페이지를 줘도 알아볼 수 있는 문구로
  const body = (await res.json().catch(() => ({}))) as { places?: Place[]; error?: string };
  if (!res.ok) throw new Error(body.error ?? `장소 검색에 실패했어요. (${res.status})`);
  return Array.isArray(body.places) ? body.places : [];
};

export interface PlaceSearchState {
  results: Place[];
  loading: boolean;
  error: string | null;
  /** 검색어가 충분히 길어 검색을 했는지 */
  searched: boolean;
}

const IDLE: PlaceSearchState = { results: [], loading: false, error: null, searched: false };

/** 결과가 어떤 검색어에서 나왔는지 함께 둔다 (검색어가 바뀌면 이전 결과를 보여주지 않기 위해) */
interface Stored extends PlaceSearchState {
  query: string;
}

export function usePlaceSearch(query: string | null, fetcher: PlaceFetcher = fetchPlaces): PlaceSearchState {
  const [state, setState] = useState<Stored>({ ...IDLE, query: "" });
  const last = useRef<{ query: string; fetcher: PlaceFetcher } | null>(null);
  const q = (query ?? "").trim();
  const enabled = q.length >= PLACE_SEARCH.minQueryLength;

  useEffect(() => {
    // 마지막으로 받은 검색어 그대로면 (입력칸을 다시 눌렀을 때 등) 다시 부르지 않는다
    if (!enabled || (last.current?.query === q && last.current.fetcher === fetcher)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetcher(q, controller.signal)
        .then((results) => {
          // 마지막 검색 결과 하나만 들고 있는다. 다른 검색어를 받으면 이것으로 바뀐다 (2026-11-25 사용자 요청)
          last.current = { query: q, fetcher };
          setState({ query: q, results, loading: false, error: null, searched: true });
        })
        .catch((e: unknown) => {
          if (controller.signal.aborted) return;
          // 화면 결과가 이 에러로 바뀌므로 들고 있던 결과도 버린다 (돌아오면 다시 부르게)
          last.current = null;
          setState({ query: q, results: [], loading: false, error: e instanceof Error ? e.message : String(e), searched: true });
        });
    }, PLACE_SEARCH.debounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, enabled, fetcher]);

  if (!enabled) return IDLE;
  // 지금 검색어의 결과가 아직 없으면 (디바운스·요청 중) 이전 결과 대신 불러오는 중
  if (state.query !== q) return { ...IDLE, loading: true };
  return { results: state.results, loading: state.loading, error: state.error, searched: state.searched };
}
