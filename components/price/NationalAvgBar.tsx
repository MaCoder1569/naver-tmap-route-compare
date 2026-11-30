"use client";
/**
 * 전국 주유소 평균가 (오피넷). 경유·휘발유를 두 줄로 늘 보여 주고(2026-11-27 사용자, B안),
 * LPG·고급휘발유를 고르면 그 유종을 한 줄 더한다. 처음 한 번 받아 둔 값만 쓴다(재호출 없음).
 */
import type { AvgPriceResponse } from "@/lib/price/avgPriceService";
import { FUEL_LABEL } from "@/lib/station/stationView";
import type { FuelType } from "@/lib/shared/types";

function diffText(diff: number): { text: string; color: string } | null {
  const d = Math.round(diff * 100) / 100;
  if (d === 0) return null;
  return d > 0 ? { text: `▲${d.toFixed(2)}`, color: "#e11d48" } : { text: `▼${Math.abs(d).toFixed(2)}`, color: "#2563eb" };
}

const ALWAYS: FuelType[] = ["diesel", "gasoline"];

function PriceLine({ avg, fuel }: { avg: AvgPriceResponse; fuel: FuelType }) {
  const p = avg.prices[fuel];
  if (!p) return <div className="text-[#6b7280]">{FUEL_LABEL[fuel]} 정보 없음</div>;
  const d = diffText(p.diff);
  return (
    <div className="whitespace-nowrap">
      {FUEL_LABEL[fuel]} <b className="tabular-nums">{Math.round(p.price).toLocaleString("ko-KR")}원</b>
      {d && (
        <span className="ml-1 tabular-nums" style={{ color: d.color }} aria-label={`전일 대비 ${p.diff > 0 ? "+" : ""}${p.diff}원`}>
          {d.text}
        </span>
      )}
    </div>
  );
}

export default function NationalAvgBar({ avg, fuel }: { avg: AvgPriceResponse; fuel: FuelType }) {
  const day = avg.date ? `${Number(avg.date.slice(5, 7))}/${Number(avg.date.slice(8, 10))}` : "";
  const fuels = ALWAYS.includes(fuel) ? ALWAYS : [...ALWAYS, fuel];
  return (
    <section aria-label="전국 평균 유가" className="flex items-center gap-3 px-1 text-xs">
      <span className="shrink-0 text-center font-semibold leading-snug text-[#374151]">
        전국 평균
        {day && (
          <>
            <br />
            {day}
          </>
        )}
      </span>
      <div className="min-w-0 space-y-0.5 leading-snug text-[#111827]">
        {fuels.map((f) => (
          <PriceLine key={f} avg={avg} fuel={f} />
        ))}
      </div>
    </section>
  );
}
