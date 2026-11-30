import { PROVIDER_COLORS } from "@/lib/shared/config";
import { BRAND } from "@/lib/shared/brand";

/** 화면 맨 위 작은 로고형 제목. 두 갈래 길(네이버 초록·TMAP 파랑) 표시 + 앱 이름.
 * 누르면 페이지를 새로 불러 처음 화면으로 (2026-11-26 사용자). next/link가 아니라 a 태그라 전체 새로고침된다. */
export default function BrandTitle() {
  return (
    <h1 className="text-[17px] font-extrabold tracking-tight">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 일부러 전체 새로고침 */}
      <a href="/" className="inline-flex items-center gap-1.5">
        <svg aria-hidden viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" strokeWidth="3" strokeLinecap="round">
          <path d="M5 20 C5 12 12 12 12 4" stroke={PROVIDER_COLORS.naver} />
          <path d="M19 20 C19 12 12 12 12 4" stroke={PROVIDER_COLORS.tmap} />
          <circle cx="12" cy="4" r="2.2" fill="#111827" stroke="none" />
        </svg>
        <span>{BRAND.name}</span>
      </a>
    </h1>
  );
}
