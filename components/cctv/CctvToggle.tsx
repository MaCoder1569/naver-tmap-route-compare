"use client";
/** 지도 오른쪽 위 CCTV 켜기·끄기 (2026-12-08 사용자: 아이콘, 색 구분 없음) */

export interface CctvToggleProps {
  on: boolean;
  loading: boolean;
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

/** 글자 없이 연한 카메라 아이콘만 (2026-12-08 사용자). 켜지면 아이콘만 진해지고 옅은 테두리 */
export default function CctvToggle({ on, loading, onToggle }: CctvToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "CCTV 끄기" : "CCTV 보기"}
      onClick={onToggle}
      className={`absolute top-2 right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm ${
        on ? "text-[#374151] ring-1 ring-[#d1d5db]" : "text-[#9ca3af]"
      }`}
    >
      {loading ? (
        <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
      ) : (
        <CameraIcon className="h-5 w-5" />
      )}
    </button>
  );
}
