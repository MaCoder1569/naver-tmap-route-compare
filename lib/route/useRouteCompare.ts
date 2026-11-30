"use client";
/**
 * /api/routes 를 부르고 (공급사, 옵션)별 결과를 모아 둔다.
 * 첫 비교는 옵션 없이(서버가 네이버 3옵션 묶음), 옵션 버튼은 아직 없는 결과만 lazy 로 부른다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getRouteOption, providersOf, selectedPairs, type RouteOptionId, type RouteSelection } from "@/lib/route/routeOptions";
import type { RoutesResponse } from "@/lib/route/routeService";
import type { Place, Provider, RouteResult } from "@/lib/shared/types";

export type RouteKey = `${Provider}:${RouteOptionId}`;
export const routeKey = (provider: Provider, option: RouteOptionId): RouteKey => `${provider}:${option}`;

export interface RoutesBody {
  origin: { lng: number; lat: number };
  destination: { lng: number; lat: number };
  waypoints?: { lng: number; lat: number }[];
  options?: RouteOptionId[];
}

export type RoutesFetcher = (body: RoutesBody, signal: AbortSignal) => Promise<RoutesResponse>;

export const fetchRoutes: RoutesFetcher = async (body, signal) => {
  const res = await fetch("/api/routes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json().catch(() => ({}))) as Partial<RoutesResponse> & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `경로를 불러오지 못했어요. (${res.status})`);
  return { results: Array.isArray(json.results) ? json.results : [], errors: Array.isArray(json.errors) ? json.errors : [] };
};

export interface Trip {
  origin: Place;
  destination: Place;
  /** 경유지 (순서대로). 없으면 빈 배열 또는 생략 */
  waypoints?: Place[];
}

export interface CompareState {
  trip: Trip | null;
  results: Partial<Record<RouteKey, RouteResult>>;
  errors: Partial<Record<RouteKey, string>>;
  pending: Partial<Record<RouteKey, true>>;
}

const EMPTY: CompareState = { trip: null, results: {}, errors: {}, pending: {} };

export function keysFor(option: RouteOptionId): RouteKey[] {
  return providersOf(getRouteOption(option)).map((p) => routeKey(p, option));
}

/** 선택(공급사마다 옵션 하나)으로 보여 줄 결과 키. 네이버 → TMAP 순 */
export function keysForSelection(sel: RouteSelection): RouteKey[] {
  return selectedPairs(sel).map(({ provider, option }) => routeKey(provider, option));
}

export function useRouteCompare(fetcher: RoutesFetcher = fetchRoutes) {
  const [state, setState] = useState<CompareState>(EMPTY);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  const tripId = useRef(0);
  const controllers = useRef(new Set<AbortController>());

  const request = useCallback(
    (trip: Trip, id: number, keys: RouteKey[], options?: RouteOptionId[]) => {
      const controller = new AbortController();
      controllers.current.add(controller);
      setState((s) => {
        const pending = { ...s.pending };
        const errors = { ...s.errors };
        for (const k of keys) {
          pending[k] = true;
          delete errors[k];
        }
        return { ...s, pending, errors };
      });
      const body: RoutesBody = {
        origin: { lng: trip.origin.lng, lat: trip.origin.lat },
        destination: { lng: trip.destination.lng, lat: trip.destination.lat },
        ...(trip.waypoints?.length ? { waypoints: trip.waypoints.map((w) => ({ lng: w.lng, lat: w.lat })) } : {}),
        ...(options ? { options } : {}),
      };
      fetcher(body, controller.signal)
        .then((res) => {
          if (tripId.current !== id) return;
          setState((s) => {
            const results = { ...s.results };
            const errors = { ...s.errors };
            const pending = { ...s.pending };
            for (const r of res.results) results[routeKey(r.provider, r.option)] = r;
            for (const e of res.errors) for (const o of e.options) errors[routeKey(e.provider, o)] = e.message;
            for (const k of keys) {
              delete pending[k];
              if (!results[k] && !errors[k]) errors[k] = "경로가 없어요.";
            }
            return { ...s, results, errors, pending };
          });
        })
        .catch((e: unknown) => {
          if (tripId.current !== id || controller.signal.aborted) return;
          const message = e instanceof Error ? e.message : String(e);
          setState((s) => {
            const errors = { ...s.errors };
            const pending = { ...s.pending };
            for (const k of keys) {
              delete pending[k];
              errors[k] = message;
            }
            return { ...s, errors, pending };
          });
        })
        .finally(() => controllers.current.delete(controller));
    },
    [fetcher],
  );

  const reset = useCallback(() => {
    tripId.current++;
    for (const c of controllers.current) c.abort();
    controllers.current.clear();
    setState(EMPTY);
  }, []);

  /** 새 비교 시작: 기본 옵션(추천) 양쪽 */
  const compare = useCallback(
    (trip: Trip, option: RouteOptionId = "recommend") => {
      reset();
      const id = tripId.current;
      setState({ ...EMPTY, trip });
      request(trip, id, keysFor(option), option === "recommend" ? undefined : [option]);
    },
    [request, reset],
  );

  /** 옵션 결과가 없으면 불러온다 (이미 있거나 불러오는 중이면 아무것도 안 함) */
  const loadOption = useCallback(
    (option: RouteOptionId) => {
      const s = stateRef.current;
      if (!s.trip) return;
      const missing = keysFor(option).filter((k) => !s.results[k] && !s.pending[k]);
      if (missing.length === 0) return;
      request(s.trip, tripId.current, missing, [option]);
    },
    [request],
  );

  return { state, compare, loadOption, reset };
}
