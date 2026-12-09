"use client";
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
