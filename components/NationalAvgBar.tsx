"use client";
/** 유종 버튼 아래 전국 주유소 평균가 (오피넷). 고른 유종 하나만 보여 주고, 유종을 바꾸면 처음 한 번 받아 둔 값에서 바로 바꾼다(재호출 없음). */
import type { AvgPriceResponse } from "@/lib/avgPriceService";
import { FUEL_LABEL } from "@/lib/stationView";
import type { FuelType } from "@/lib/types";

function diffText(diff: number): { text: string; color: string } | null {
  const d = Math.round(diff * 100) / 100;
  if (d === 0) return null;
  return d > 0 ? { text: `▲${d.toFixed(2)}`, color: "#e11d48" } : { text: `▼${Math.abs(d).toFixed(2)}`, color: "#2563eb" };
}

export default function NationalAvgBar({ avg, fuel }: { avg: AvgPriceResponse; fuel: FuelType }) {
  const p = avg.prices[fuel];
  const day = avg.date ? `${Number(avg.date.slice(5, 7))}/${Number(avg.date.slice(8, 10))}` : "";
  const d = p ? diffText(p.diff) : null;
  return (
    <section aria-label="전국 평균 유가" className="flex items-baseline gap-2 px-1 text-xs text-[#6b7280]">
      <span>전국 평균{day && ` ${day}`}</span>
      {p ? (
        <span className="whitespace-nowrap text-[#111827]">
          {FUEL_LABEL[fuel]} <b className="tabular-nums">{Math.round(p.price).toLocaleString("ko-KR")}원</b>
          {d && (
            <span className="ml-0.5 tabular-nums" style={{ color: d.color }} aria-label={`전일 대비 ${p.diff > 0 ? "+" : ""}${p.diff}원`}>
              {d.text}
            </span>
          )}
        </span>
      ) : (
        <span>{FUEL_LABEL[fuel]} 정보 없음</span>
      )}
    </section>
  );
}
