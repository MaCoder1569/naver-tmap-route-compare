"use client";
/** 지도 바로 아래 전국 주유소 평균가 (오피넷). 선택한 유종을 굵게. */
import type { AvgPriceResponse } from "@/lib/avgPriceService";
import { FUEL_CHOICES, FUEL_LABEL } from "@/lib/stationView";
import type { FuelType } from "@/lib/types";

function diffText(diff: number): { text: string; color: string } | null {
  const d = Math.round(diff * 100) / 100;
  if (d === 0) return null;
  return d > 0 ? { text: `▲${d.toFixed(2)}`, color: "#e11d48" } : { text: `▼${Math.abs(d).toFixed(2)}`, color: "#2563eb" };
}

export default function NationalAvgBar({ avg, fuel }: { avg: AvgPriceResponse; fuel: FuelType }) {
  const fuels = FUEL_CHOICES.filter((f) => avg.prices[f]);
  if (fuels.length === 0) return null;
  const day = avg.date ? `${Number(avg.date.slice(5, 7))}/${Number(avg.date.slice(8, 10))}` : "";
  return (
    <section aria-label="전국 평균 유가" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-[#f9fafb] px-3 py-2 text-xs">
      <span className="font-semibold text-[#4b5563]">전국 평균{day && ` ${day}`}</span>
      {fuels.map((f) => {
        const p = avg.prices[f]!;
        const d = diffText(p.diff);
        const on = f === fuel;
        return (
          <span key={f} className={`whitespace-nowrap ${on ? "text-[#111827]" : "text-[#6b7280]"}`}>
            {FUEL_LABEL[f]} <b className={`tabular-nums ${on ? "text-sm" : "font-medium"}`}>{Math.round(p.price).toLocaleString("ko-KR")}원</b>
            {d && (
              <span className="ml-0.5 tabular-nums" style={{ color: d.color }} aria-label={`전일 대비 ${p.diff > 0 ? "+" : ""}${p.diff}원`}>
                {d.text}
              </span>
            )}
          </span>
        );
      })}
    </section>
  );
}
