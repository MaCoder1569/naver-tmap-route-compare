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
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetcher(q, controller.signal)
        .then((results) => setState({ query: q, results, loading: false, error: null, searched: true }))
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
  // 지금 검색어의 결과가 아직 없으면 (디바운스·요청 중) 이전 결과 대신 불러오는 중
  if (state.query !== q) return { ...IDLE, loading: true };
  return { results: state.results, loading: state.loading, error: state.error, searched: state.searched };
}
