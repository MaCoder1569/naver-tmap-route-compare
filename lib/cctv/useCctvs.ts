"use client";
/**
 * 경로 CCTV: 지도 오른쪽 위 버튼을 켰을 때만 /api/cctv 를 부른다.
 * 켜 둔 채 옵션을 바꾸면 보이는 경로로 다시 부르고, 받아 둔 결과는 경로마다 재사용한다.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CctvResponse } from "@/lib/cctv/cctvService";
import type { LngLat, Provider, TrafficSpan } from "@/lib/shared/types";

export interface CctvBody {
  /** jams: 서행·정체 구간 [시작, 끝] 꼭짓점 번호 → 서버가 그 칸은 모두, 나머지는 띄엄띄엄 부른다 */
  routes: { provider: Provider; path: LngLat[]; jams?: [number, number][] }[];
}

/** 화면의 경로 (혼잡도가 있으면 함께) */
export type CctvRoute = { provider: Provider; path: LngLat[]; traffic?: TrafficSpan[] };

export function jamsOf(traffic: TrafficSpan[] | undefined): [number, number][] {
  return (traffic ?? []).filter((t) => t.level !== "smooth").map((t) => [t.from, t.to]);
}
export type CctvFetcher = (body: CctvBody, signal: AbortSignal) => Promise<CctvResponse>;

/** 서버는 약 22초 안에 답한다. 그보다 오래 걸리면(네트워크·함수 멈춤) 기다리지 않고 오류로 보인다 */
export const CCTV_CLIENT_TIMEOUT_MS = 30_000;

export const fetchCctvs: CctvFetcher = async (body, signal) => {
  // AbortSignal.any·timeout 은 예전 iOS Safari 에 없어 직접 묶는다
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CCTV_CLIENT_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal.addEventListener("abort", onAbort);
  let res: Response;
  let text: string;
  try {
    // 본문을 다 읽을 때까지 시간 제한·취소를 유지한다 (머리만 오고 본문이 멈출 수 있음, Codex 리뷰)
    res = await fetch("/api/cctv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    text = await res.text();
  } catch (e) {
    if (timedOut && !signal.aborted) throw new Error("CCTV 를 불러오는 데 너무 오래 걸려요.");
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", onAbort);
  }
  let json: Partial<CctvResponse> & { error?: string } = {};
  try {
    json = JSON.parse(text);
  } catch {
    // JSON 이 아니면 아래에서 상태 코드로 안내
  }
  if (!res.ok) throw new Error(json.error ?? `CCTV 를 불러오지 못했어요. (${res.status})`);
  if (!Array.isArray(json.cctvs)) throw new Error("CCTV 응답 형식이 올바르지 않아요.");
  return json as CctvResponse;
};

const pathIds = new WeakMap<LngLat[], number>();
let nextPathId = 0;
/** 같은 경로 결과 객체면 같은 키 */
export function cctvKey(routes: CctvBody["routes"]): string {
  return routes
    .map((r) => {
      let id = pathIds.get(r.path);
      if (id === undefined) pathIds.set(r.path, (id = ++nextPathId));
      return `${r.provider}:${id}`;
    })
    .join(",");
}

type Entry = { data: CctvResponse } | { error: string };

export interface CctvState {
  loading: boolean;
  data: CctvResponse | null;
  error: string | null;
}

export function useCctvs(routes: CctvRoute[], enabled: boolean, fetcher: CctvFetcher = fetchCctvs) {
  const key = enabled && routes.length > 0 ? cctvKey(routes) : null;
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const [attempt, setAttempt] = useState(0);
  // 이미 받았거나 실패한 키 (효과에서 다시 부르지 않게)
  const settled = useRef(new Set<string>());
  const latest = useRef(routes);
  useEffect(() => {
    latest.current = routes;
  });

  useEffect(() => {
    if (!key || settled.current.has(key)) return;
    const controller = new AbortController();
    fetcher({ routes: latest.current.map((r) => ({ provider: r.provider, path: r.path, jams: jamsOf(r.traffic) })) }, controller.signal)
      .then((data): Entry => ({ data }))
      .catch((e: unknown): Entry | null =>
        controller.signal.aborted ? null : { error: e instanceof Error ? e.message : "CCTV 를 불러오지 못했어요." },
      )
      .then((entry) => {
        if (!entry || controller.signal.aborted) return;
        settled.current.add(key);
        setEntries((prev) => ({ ...prev, [key]: entry }));
      });
    return () => controller.abort();
  }, [key, fetcher, attempt]);

  /** 실패한 결과를 버리고 다시 부른다 */
  const retry = useCallback(() => {
    if (!key) return;
    settled.current.delete(key);
    setEntries((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setAttempt((n) => n + 1);
  }, [key]);

  const entry = key ? entries[key] : undefined;
  const state: CctvState = {
    loading: Boolean(key) && !entry,
    data: entry && "data" in entry ? entry.data : null,
    error: entry && "error" in entry ? entry.error : null,
  };
  return { state, retry };
}
