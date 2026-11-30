"use client";
/** 주유소 보기 전환: 최저가(경로별 싼 5곳, 2026-11-27 "TOP5" 뺌) / 전체(가는 길의 모든 주유소) / 주변(현재 위치 반경 5km, 따로 조회). */
import { type StationViewMode } from "@/lib/station/stationView";

const LABEL: Record<StationViewMode, string> = { all: "전체", top: "최저가", nearby: "주변" };

export default function StationViewToggle({ value, onChange }: { value: StationViewMode; onChange: (m: StationViewMode) => void }) {
  return (
    <div role="radiogroup" aria-label="주유소 보기" className="grid grid-cols-3 rounded-xl bg-[#f3f4f6] p-1">
      {(["top", "all", "nearby"] as const).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={`h-9 rounded-lg text-sm whitespace-nowrap ${value === m ? "bg-white font-semibold text-[#111827] shadow-sm" : "text-[#4b5563]"}`}
        >
          {LABEL[m]}
        </button>
      ))}
    </div>
  );
}
