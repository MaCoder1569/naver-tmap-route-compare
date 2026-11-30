"use client";
/** 주유소 보기 "주변": 누를 때만 /api/stations/nearby 를 부른다. 지금 검색에서 받은 결과만 메모리에 둔다. */
import { useCallback, useRef, useState } from "react";
import type { NearbyResponse } from "@/lib/station/nearbyService";
import type { FuelType, LngLat } from "@/lib/shared/types";

export interface NearbyBody {
  center: LngLat;
  fuel: FuelType;
}
export type NearbyFetcher = (body: NearbyBody, signal: AbortSignal) => Promise<NearbyResponse>;

export const fetchNearby: NearbyFetcher = async (body, signal) => {
  const res = await fetch("/api/stations/nearby", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json().catch(() => ({}))) as Partial<NearbyResponse> & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `주변 주유소를 불러오지 못했어요. (${res.status})`);
  if (!Array.isArray(json.stations)) throw new Error("주변 주유소 응답 형식이 올바르지 않아요.");
  return json as NearbyResponse;
};

export interface NearbyState {
  loading: boolean;
  data: NearbyResponse | null;
  error: string | null;
}

const IDLE: NearbyState = { loading: false, data: null, error: null };
const keyOf = (b: NearbyBody) => `${b.fuel}|${b.center.join(",")}`;

export function useNearbyStations(fetcher: NearbyFetcher = fetchNearby) {
  const [state, setState] = useState<NearbyState>(IDLE);
  const controller = useRef<AbortController | null>(null);
  const cache = useRef(new Map<string, NearbyResponse>());

  const clear = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setState(IDLE);
  }, []);

  const forget = useCallback(() => {
    clear();
    cache.current.clear();
  }, [clear]);

  /** 위치를 찾는 동안 로딩으로 보여 준다 */
  const start = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setState((s) => ({ ...s, loading: true, error: null }));
  }, []);

  const load = useCallback(
    (body: NearbyBody) => {
      controller.current?.abort();
      controller.current = null;
      const key = keyOf(body);
      const hit = cache.current.get(key);
      if (hit) {
        setState({ loading: false, data: hit, error: null });
        return;
      }
      const c = new AbortController();
      controller.current = c;
      setState((s) => ({ ...s, loading: true, error: null }));
      fetcher(body, c.signal)
        .then((data) => {
          if (controller.current !== c) return;
          controller.current = null;
          cache.current.set(key, data);
          setState({ loading: false, data, error: null });
        })
        .catch((e: unknown) => {
          if (controller.current !== c || c.signal.aborted) return;
          controller.current = null;
          setState({ loading: false, data: null, error: e instanceof Error ? e.message : String(e) });
        });
    },
    [fetcher],
  );

  return { state, start, load, clear, forget };
}
