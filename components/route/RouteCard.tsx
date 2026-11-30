"use client";
import { PROVIDER_COLORS } from "@/lib/shared/config";
import { PROVIDER_LABEL, formatDistance, formatDuration, formatEta, formatWon } from "@/lib/route/routeFormat";
import type { Provider, RouteResult } from "@/lib/shared/types";

export interface RouteCardProps {
  provider: Provider;
  result?: RouteResult;
  error?: string;
  loading?: boolean;
  /** 회사 이름 옆 옵션 이름 (두 회사 옵션이 다를 때만) */
  optionLabel?: string;
  /** 더 빠를 때 "N분 빠름" */
  fasterBy?: number;
  highlighted?: boolean;
  dimmed?: boolean;
  onSelect?: () => void;
  now?: Date;
}

export default function RouteCard({ provider, result, error, loading, optionLabel, fasterBy, highlighted, dimmed, onSelect, now }: RouteCardProps) {
  const color = PROVIDER_COLORS[provider];
  const label = PROVIDER_LABEL[provider];

  // 두 카드가 늘 같은 구조·높이가 되도록 모든 줄은 한 줄 고정(줄바꿈 없음).
  // 제목 줄: 회사 이름 + (더 빠른 쪽만) "N분 빠름" 배지. 배지가 없어도 줄 높이는 같다(h-6).
  const head = (
    <span className="flex h-6 min-w-0 items-center gap-1.5 text-sm font-semibold whitespace-nowrap">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      <span className="shrink-0">{label}</span>
      {fasterBy ? (
        <span
          className="ml-auto shrink-0 rounded-full px-1.5 py-0.5 text-[11px] leading-none font-semibold text-white"
          style={{ backgroundColor: color }}
        >
          {fasterBy}분 빠름
        </span>
      ) : null}
    </span>
  );

  // 두 회사 옵션이 다를 때 고른 옵션은 카드 맨 아래 줄에 (두 카드 모두 같이 붙음)
  const option = optionLabel ? (
    <span className="mt-auto truncate pt-1 text-xs font-semibold whitespace-nowrap" style={{ color }}>
      {optionLabel}
    </span>
  ) : null;

  if (loading && !result) {
    return (
      <div className="flex min-h-28 flex-col gap-2 rounded-2xl border border-[#e5e7eb] bg-white p-3" aria-busy="true">
        {head}
        <span className="h-7 w-20 animate-pulse rounded bg-[#f3f4f6]" />
        <span className="h-4 w-28 animate-pulse rounded bg-[#f3f4f6]" />
        {option}
      </div>
    );
  }

  if (!result) {
    return (
      <div role="alert" className="flex min-h-28 flex-col gap-1.5 rounded-2xl border border-[#fecaca] bg-[#fef2f2] p-3">
        {head}
        <span className="text-sm font-medium text-[#b91c1c]">{label} 경로를 불러오지 못했어요</span>
        {error && <span className="line-clamp-2 text-xs text-[#7f1d1d]">{error}</span>}
        {option}
      </div>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={Boolean(highlighted)}
      aria-label={`${label}${optionLabel ? ` ${optionLabel}` : ""} 경로 ${formatDuration(result.durationSec)}`}
      onClick={onSelect}
      className={`flex min-h-28 w-full flex-col gap-1 rounded-2xl border-2 bg-white p-3 text-left transition-opacity ${
        dimmed ? "opacity-50" : ""
      }`}
      style={{ borderColor: highlighted ? color : "#e5e7eb" }}
    >
      {head}
      <span className="text-2xl leading-tight font-bold tabular-nums">{formatDuration(result.durationSec)}</span>
      <span className="truncate text-xs whitespace-nowrap text-[#4b5563]">{formatEta(result.durationSec, now)}</span>
      <span className="truncate text-xs whitespace-nowrap text-[#4b5563] tabular-nums">{formatDistance(result.distanceM)}</span>
      <span className="truncate text-xs whitespace-nowrap text-[#4b5563] tabular-nums">통행료 {formatWon(result.tollFare)}</span>
      {option}
    </button>
  );
}
