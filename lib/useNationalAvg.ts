"use client";
/** 전국 평균가: 화면을 열 때 한 번 부른다. 실패하면 조용히 숨긴다 (다른 기능은 그대로). */
import { useEffect, useState } from "react";
import type { AvgPriceResponse } from "@/lib/avgPriceService";

export type AvgPriceFetcher = (signal: AbortSignal) => Promise<AvgPriceResponse>;

export const fetchNationalAvg: AvgPriceFetcher = async (signal) => {
  const res = await fetch("/api/prices", { signal });
  if (!res.ok) throw new Error(`평균가를 불러오지 못했어요. (${res.status})`);
  return (await res.json()) as AvgPriceResponse;
};

export function useNationalAvg(fetcher: AvgPriceFetcher = fetchNationalAvg): AvgPriceResponse | null {
  const [avg, setAvg] = useState<AvgPriceResponse | null>(null);
  useEffect(() => {
    const c = new AbortController();
    fetcher(c.signal)
      .then((a) => {
        if (!c.signal.aborted && a && typeof a === "object" && a.prices) setAvg(a);
      })
      .catch(() => {
        // 평균가는 참고용이라 실패해도 알리지 않는다
      });
    return () => c.abort();
  }, [fetcher]);
  return avg;
}
