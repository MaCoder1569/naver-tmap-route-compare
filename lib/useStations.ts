"use client";
/** "주유소 보기"를 눌렀을 때만 /api/stations 를 부른다 (오피넷 하루 300회). */
import { useCallback, useRef, useState } from "react";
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

export function useStations(fetcher: StationsFetcher = fetchStations) {
  const [state, setState] = useState<StationsState>(IDLE);
  const controller = useRef<AbortController | null>(null);

  const clear = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setState(IDLE);
  }, []);

  const load = useCallback(
    (body: StationsBody) => {
      controller.current?.abort();
      const c = new AbortController();
      controller.current = c;
      setState((s) => ({ ...s, loading: true, error: null }));
      fetcher(body, c.signal)
        .then((data) => {
          if (controller.current === c) setState({ loading: false, data, error: null });
        })
        .catch((e: unknown) => {
          if (controller.current !== c || c.signal.aborted) return;
          setState({ loading: false, data: null, error: e instanceof Error ? e.message : String(e) });
        });
    },
    [fetcher],
  );

  return { state, load, clear };
}
