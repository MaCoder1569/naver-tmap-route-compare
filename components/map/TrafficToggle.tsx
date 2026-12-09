"use client";
import { TRAFFIC_LINE_MODES, type TrafficLineMode } from "@/lib/shared/config";
/**
 * 지도 오른쪽 위, CCTV 버튼 왼쪽의 실시간 교통 켜기·끄기 (2026-12-09 사용자: CCTV 처럼 아이콘만).
 * 모양은 CCTV 버튼과 같다: 꺼지면 연한 아이콘, 켜지면 진한 아이콘 + 옅은 테두리.
 */
export interface TrafficToggleProps {
  on: boolean;
  onToggle: () => void;
}

export function TrafficLightIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <rect x="7" y="2" width="10" height="20" rx="3" />
      <circle cx="12" cy="7" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="12" cy="17" r="1.5" />
    </svg>
  );
}

export default function TrafficToggle({ on, onToggle }: TrafficToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "실시간 교통 끄기" : "실시간 교통 보기"}
      onClick={onToggle}
      className={`absolute top-2 right-12 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm ${
        on ? "text-[#374151] ring-1 ring-[#d1d5db]" : "text-[#9ca3af]"
      }`}
    >
      <TrafficLightIcon className="h-5 w-5" />
    </button>
  );
}

export interface TrafficModeChipProps {
  mode: TrafficLineMode;
  onChange: (mode: TrafficLineMode) => void;
}

/** 실시간 교통을 켜면 신호등 바로 아래에 뜨는 "옆으로 | 반투명" 선택 칸 (2026-12-09 사용자) */
export function TrafficModeChip({ mode, onChange }: TrafficModeChipProps) {
  return (
    <div
      role="radiogroup"
      aria-label="경로 선 보기"
      className="absolute top-12 right-2 z-10 flex overflow-hidden rounded-full bg-white/95 text-[12px] shadow-sm ring-1 ring-[#e5e7eb]"
    >
      {TRAFFIC_LINE_MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          role="radio"
          aria-checked={mode === m.mode}
          onClick={() => onChange(m.mode)}
          className={`px-3 py-1.5 ${mode === m.mode ? "bg-[#374151] font-bold text-white" : "text-[#4b5563]"}`}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
