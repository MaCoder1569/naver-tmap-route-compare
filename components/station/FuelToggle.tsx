"use client";
/** 유종 선택: 칸을 정확히 삼등분해 꽉 채운다 (2026-11-26 사용자). 아래 TOP5/전체 전환과 같은 모양. */
import { FUEL_CHOICES, FUEL_LABEL } from "@/lib/station/stationView";
import type { FuelType } from "@/lib/shared/types";

export default function FuelToggle({ value, onChange }: { value: FuelType; onChange: (f: FuelType) => void }) {
  return (
    <div role="radiogroup" aria-label="유종" className="grid w-full grid-cols-3 rounded-xl bg-[#f3f4f6] p-1">
      {FUEL_CHOICES.map((f) => (
        <button
          key={f}
          type="button"
          role="radio"
          aria-checked={value === f}
          onClick={() => onChange(f)}
          className={`h-9 rounded-lg text-sm whitespace-nowrap ${
            value === f ? "bg-white font-semibold text-[#111827] shadow-sm" : "text-[#4b5563]"
          }`}
        >
          {FUEL_LABEL[f]}
        </button>
      ))}
    </div>
  );
}
