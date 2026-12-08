"use client";
/** 지도 오른쪽 위 CCTV 켜기·끄기 (2026-12-08 사용자: 아이콘, 색 구분 없음) */

export interface CctvToggleProps {
  on: boolean;
  loading: boolean;
  /** 켜져 있고 불러온 개수 */
  count?: number;
  onToggle: () => void;
}

export function CameraIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 7h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H3z" />
      <path d="m16 11 5-3v8l-5-3z" />
    </svg>
  );
}

export default function CctvToggle({ on, loading, count, onToggle }: CctvToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "CCTV 끄기" : "CCTV 보기"}
      onClick={onToggle}
      className={`absolute top-2 right-2 z-10 flex h-9 items-center gap-1 rounded-full px-3 text-xs font-bold shadow-md ${
        on ? "bg-[#111827] text-white" : "bg-white text-[#111827]"
      }`}
    >
      {loading ? (
        <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        <CameraIcon className="h-4 w-4" />
      )}
      CCTV
      {on && count !== undefined && !loading && <span className="tabular-nums opacity-80">{count}</span>}
    </button>
  );
}
