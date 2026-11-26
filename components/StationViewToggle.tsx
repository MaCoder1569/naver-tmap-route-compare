"use client";
/** 주유소 보기 전환: 구간별 최저가(지도는 뭉친 곳마다 1곳) / 최저가 TOP5. 같은 데이터라 다시 부르지 않는다. */
import { TOP_N, type StationViewMode } from "@/lib/stationView";

const LABEL: Record<StationViewMode, string> = { all: "구간별 최저가", top: `최저가 TOP${TOP_N}` };

export default function StationViewToggle({ value, onChange }: { value: StationViewMode; onChange: (m: StationViewMode) => void }) {
  return (
    <div role="radiogroup" aria-label="주유소 보기" className="grid grid-cols-2 rounded-xl bg-[#f3f4f6] p-1">
      {(["top", "all"] as const).map((m) => (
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
