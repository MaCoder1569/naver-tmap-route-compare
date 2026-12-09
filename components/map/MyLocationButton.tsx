"use client";
/** 지도 오른쪽 아래 "내 위치" 버튼 (네이버 앱처럼 과녁 모양). 누르면 내 위치로 지도를 옮긴다. */
export interface MyLocationButtonProps {
  on: boolean;
  locating: boolean;
  onClick: () => void;
}

export default function MyLocationButton({ on, locating, onClick }: MyLocationButtonProps) {
  return (
    <button
      type="button"
      aria-label="내 위치로 이동"
      onClick={onClick}
      className={`absolute right-2 bottom-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm ${on ? "text-[#2563eb]" : "text-[#374151]"}`}
    >
      <svg
        viewBox="0 0 24 24"
        aria-hidden
        className={`h-5 w-5 ${locating ? "animate-pulse" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
      >
        <circle cx="12" cy="12" r="6.5" />
        <circle cx="12" cy="12" r="2" fill={on ? "currentColor" : "none"} />
        <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
      </svg>
    </button>
  );
}
