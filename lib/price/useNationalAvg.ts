"use client";
/** 전국 평균가: 화면을 열 때 한 번 부른다. 실패하면 "오피넷 연결 실패" 한 줄만 (다른 기능은 그대로). */
import { useEffect, useState } from "react";
import type { AvgPriceResponse } from "@/lib/price/avgPriceService";

export type AvgPriceFetcher = (signal: AbortSignal) => Promise<AvgPriceResponse>;

export const fetchNationalAvg: AvgPriceFetcher = async (signal) => {
  const res = await fetch("/api/prices", { signal });
  if (!res.ok) throw new Error(`평균가를 불러오지 못했어요. (${res.status})`);
  return (await res.json()) as AvgPriceResponse;
};

export interface NationalAvgState {
  avg: AvgPriceResponse | null;
  /** 불러오기에 실패했는지 (실패하면 "오피넷 연결 실패" 한 줄만 보여 준다) */
  failed: boolean;
}

export function useNationalAvg(fetcher: AvgPriceFetcher = fetchNationalAvg): NationalAvgState {
  const [state, setState] = useState<NationalAvgState>({ avg: null, failed: false });
  useEffect(() => {
    const c = new AbortController();
    fetcher(c.signal)
      .then((a) => {
        if (c.signal.aborted) return;
        setState(a && typeof a === "object" && a.prices ? { avg: a, failed: false } : { avg: null, failed: true });
      })
      .catch(() => {
        // 평균가는 참고용이라 다른 기능은 그대로 두고, 무엇이 안 되는지만 한 줄로 알린다 (2026-11-26 사용자)
        if (!c.signal.aborted) setState({ avg: null, failed: true });
      });
    return () => c.abort();
  }, [fetcher]);
  return state;
}
