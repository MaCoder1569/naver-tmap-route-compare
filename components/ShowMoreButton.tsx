"use client";
/** 목록 펼치기/접기 버튼: 처음엔 5곳만, 나머지는 이 버튼으로 연다 (2026-11-27 사용자). */
export const LIST_PAGE = 5;

export default function ShowMoreButton({ rest, expanded, onToggle }: { rest: number; expanded: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className="flex w-full items-center justify-center gap-1.5 border-t border-[#f3f4f6] py-3 text-sm font-semibold text-[#374151]"
    >
      {expanded ? "접기" : `나머지 ${rest}곳 펼치기`}
      <span aria-hidden>{expanded ? "▴" : "▾"}</span>
    </button>
  );
}
