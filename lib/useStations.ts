"use client";
/** "주유소 보기"를 눌렀을 때만 /api/stations 를 부른다 (오피넷 하루 300회). */
import { useCallback, useRef, useState } from "react";
import { CACHE_TTL_MS } from "@/lib/config";
import type { StationsResponse } from "@/lib/stationService";
import type { FuelType, LngLat, Provider } from "@/lib/types";

export interface StationsBody {
  routes: { provider: Provider; path: LngLat[] }[];
  fuel: FuelType;
}
export type StationsFetcher = (body: StationsBody, signal: AbortSignal) => Promise<StationsResponse>;

export const fetchStations: StationsFetcher = async (body, signal) => {
  const res = await fetch("/api/stations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json().catch(() => ({}))) as Partial<StationsResponse> & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `주유소를 불러오지 못했어요. (${res.status})`);
  return json as StationsResponse;
};

export interface StationsState {
  loading: boolean;
  data: StationsResponse | null;
  error: string | null;
}

const IDLE: StationsState = { loading: false, data: null, error: null };

const MAX_CACHED = 20;

/** 경로 배열마다 번호를 붙여 (경로들, 유종)을 짧은 키로 만든다. 같은 경로 결과 객체면 같은 키. */
const pathIds = new WeakMap<LngLat[], number>();
let nextPathId = 0;
function pathId(path: LngLat[]): number {
  let id = pathIds.get(path);
  if (id === undefined) {
    id = ++nextPathId;
    pathIds.set(path, id);
  }
  return id;
}
export function stationsKey(body: StationsBody): string {
  return `${body.fuel}|${body.routes.map((r) => `${r.provider}:${pathId(r.path)}`).join(",")}`;
}

export function useStations(fetcher: StationsFetcher = fetchStations) {
  const [state, setState] = useState<StationsState>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const loadingKey = useRef<string | null>(null);
  // 숨겼다 다시 보기, 유종·옵션을 되돌릴 때 서버(오피넷)를 다시 부르지 않게 받은 결과를 둔다 (서버 캐시와 같은 10분)
  const cache = useRef(new Map<string, { data: StationsResponse; at: number }>());

  const clear = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    loadingKey.current = null;
    setState(IDLE);
  }, []);

  const load = useCallback(
    (body: StationsBody) => {
      const key = stationsKey(body);
      // 같은 요청을 이미 불러오는 중이면 그대로 기다린다
      if (controller.current && loadingKey.current === key) return;
      controller.current?.abort();
      controller.current = null;
      loadingKey.current = null;
      const hit = cache.current.get(key);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS.stations) {
        setState({ loading: false, data: hit.data, error: null });
        return;
      }
      const c = new AbortController();
      controller.current = c;
      loadingKey.current = key;
      setState((s) => ({ ...s, loading: true, error: null }));
      fetcher(body, c.signal)
        .then((data) => {
          if (controller.current !== c) return;
          controller.current = null;
          loadingKey.current = null;
          cache.current.set(key, { data, at: Date.now() });
          if (cache.current.size > MAX_CACHED) cache.current.delete(cache.current.keys().next().value!);
          setState({ loading: false, data, error: null });
        })
        .catch((e: unknown) => {
          if (controller.current !== c || c.signal.aborted) return;
          controller.current = null;
          loadingKey.current = null;
          setState({ loading: false, data: null, error: e instanceof Error ? e.message : String(e) });
        });
    },
    [fetcher],
  );

  return { state, load, clear };
}
