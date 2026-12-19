"use client";
/**
 * 지도 오른쪽 위, CCTV 버튼 왼쪽의 실시간 교통 켜기·끄기 (2026-12-09 사용자: CCTV 처럼 아이콘만).
 * 모양은 CCTV 버튼과 같다: 꺼지면 연한 아이콘, 켜지면 진한 아이콘 + 옅은 테두리.
 * CCTV 를 꺼 두면(CCTV_FEATURE) 빈자리 없이 맨 오른쪽에 붙는다 (2026-12-19 사용자).
 */
export interface TrafficToggleProps {
  on: boolean;
  onToggle: () => void;
  /** 오른쪽에 CCTV 버튼이 없으면 true: 맨 오른쪽(right-2)에 붙인다 */
  rightmost?: boolean;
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

export default function TrafficToggle({ on, onToggle, rightmost = false }: TrafficToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "실시간 교통 끄기" : "실시간 교통 보기"}
      onClick={onToggle}
      className={`absolute top-2 ${rightmost ? "right-2" : "right-12"} z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm ${
        on ? "text-[#374151] ring-1 ring-[#d1d5db]" : "text-[#9ca3af]"
      }`}
    >
      <TrafficLightIcon className="h-5 w-5" />
    </button>
  );
}

export interface TranslucentToggleProps {
  on: boolean;
  onToggle: () => void;
  /** 신호등이 맨 오른쪽에 붙었을 때: 화면 밖으로 넘치지 않게 오른쪽 끝을 맞춘다 */
  rightmost?: boolean;
}

/**
 * 실시간 교통을 켜면 신호등 바로 아래에 뜨는 "반투명" 켜기·끄기 (2026-12-09 사용자).
 * 꺼져 있으면 경로 선은 도로 옆으로 비켜 그리고(기본), 켜면 원래 자리에 반투명으로.
 */
export function TranslucentToggle({ on, onToggle, rightmost = false }: TranslucentToggleProps) {
  // 신호등(top-2 right-12 w-9)과 같은 폭의 칸 가운데에 두어 신호등 바로 밑에 오게 한다.
  // 신호등이 맨 오른쪽(right-2)이면 가운데 맞춤은 화면 밖으로 넘치므로 오른쪽 끝을 맞춘다.
  return (
    <div className={`pointer-events-none absolute top-12 z-10 flex ${rightmost ? "right-2 justify-end" : "right-12 w-9 justify-center"}`}>
      <button
        type="button"
        aria-pressed={on}
        onClick={onToggle}
        className={`pointer-events-auto shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] shadow-sm ${
          on ? "bg-[#374151] font-bold text-white" : "bg-white/95 text-[#4b5563] ring-1 ring-[#e5e7eb]"
        }`}
      >
        반투명
      </button>
    </div>
  );
}
