import { PROVIDER_COLORS } from "@/lib/config";
import { BRAND } from "@/lib/brand";

/** 화면 맨 위 작은 로고형 제목. 두 갈래 길(네이버 초록·TMAP 파랑) 표시 + 앱 이름. */
export default function BrandTitle() {
  return (
    <h1 className="flex items-center gap-1.5 text-[17px] font-extrabold tracking-tight">
      <svg aria-hidden viewBox="0 0 24 24" className="h-[22px] w-[22px] shrink-0" fill="none" strokeWidth="3" strokeLinecap="round">
        <path d="M5 20 C5 12 12 12 12 4" stroke={PROVIDER_COLORS.naver} />
        <path d="M19 20 C19 12 12 12 12 4" stroke={PROVIDER_COLORS.tmap} />
        <circle cx="12" cy="4" r="2.2" fill="#111827" stroke="none" />
      </svg>
      <span>{BRAND.name}</span>
    </h1>
  );
}
