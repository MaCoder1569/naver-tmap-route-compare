"use client";
/** "주유소 보기"를 눌렀을 때만 /api/stations 를 부른다 (오피넷 하루 300회). */
import { useCallback, useRef, useState } from "react";
import type { StationsResponse } from "@/lib/station/stationService";
import type { FuelType, LngLat, PathSpan, Provider } from "@/lib/shared/types";

export interface StationsBody {
  routes: { provider: Provider; path: LngLat[]; highways?: PathSpan[] }[];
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
  // 모양이 다른 응답이 화면을 깨뜨리지 않게
  if (!Array.isArray(json.routes) || json.routes.some((r) => !r || !Array.isArray(r.stations))) {
    throw new Error("주유소 응답 형식이 올바르지 않아요.");
  }
  return json as StationsResponse;
};

export interface StationsState {
  loading: boolean;
  data: StationsResponse | null;
  error: string | null;
}

const IDLE: StationsState = { loading: false, data: null, error: null };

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
  // 지금 검색(출발·도착)에서 받은 결과만 둔다. 숨겼다 다시 보기, 유종·옵션 전환은 여기서 꺼내 쓰고,
  // 새로 검색하면 forget() 으로 비운다 (2026-11-25 사용자 요청. 시간 제한 없음)
  const cache = useRef(new Map<string, StationsResponse>());

  /** 화면에서만 지운다 (받아 둔 결과는 그대로) */
  const clear = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    loadingKey.current = null;
    setState(IDLE);
  }, []);

  /** 새 검색: 화면도 지우고 받아 둔 결과도 버린다 */
  const forget = useCallback(() => {
    clear();
    cache.current.clear();
  }, [clear]);

  const load = useCallback(
    (body: StationsBody) => {
      const key = stationsKey(body);
      // 같은 요청을 이미 불러오는 중이면 그대로 기다린다
      if (controller.current && loadingKey.current === key) return;
      controller.current?.abort();
      controller.current = null;
      loadingKey.current = null;
      const hit = cache.current.get(key);
      if (hit) {
        setState({ loading: false, data: hit, error: null });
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
          cache.current.set(key, data);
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

  return { state, load, clear, forget };
}
