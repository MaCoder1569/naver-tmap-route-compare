"use client";
import { PROVIDER_COLORS } from "@/lib/config";
import { PROVIDER_LABEL, formatDistance, formatDuration, formatEta, formatWon } from "@/lib/routeFormat";
import type { Provider, RouteResult } from "@/lib/types";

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

  // 모바일 카드 폭(약 140px)에서도 줄바꿈 없이: 회사 이름은 줄지 않고, 옵션 이름만 말줄임
  const head = (
    <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold whitespace-nowrap">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      <span className="shrink-0">{label}</span>
      {optionLabel && <span className="min-w-0 truncate font-medium" style={{ color }}>{optionLabel}</span>}
    </span>
  );

  // "N분 빠름"은 제목 줄이 아니라 카드 맨 아래 줄에 둔다(제목 줄이 좁아 깨지지 않게, 두 카드 시간 줄 높이도 맞게)
  const badge = fasterBy ? (
    <span
      className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-white"
      style={{ backgroundColor: color }}
    >
      {fasterBy}분 빠름
    </span>
  ) : null;

  if (loading && !result) {
    return (
      <div className="flex min-h-28 flex-col gap-2 rounded-2xl border border-[#e5e7eb] bg-white p-3" aria-busy="true">
        {head}
        <span className="h-7 w-20 animate-pulse rounded bg-[#f3f4f6]" />
        <span className="h-4 w-28 animate-pulse rounded bg-[#f3f4f6]" />
      </div>
    );
  }

  if (!result) {
    return (
      <div role="alert" className="flex min-h-28 flex-col gap-1.5 rounded-2xl border border-[#fecaca] bg-[#fef2f2] p-3">
        {head}
        <span className="text-sm font-medium text-[#b91c1c]">{label} 경로를 불러오지 못했어요</span>
        {error && <span className="line-clamp-2 text-xs text-[#7f1d1d]">{error}</span>}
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
      <span className="text-xs whitespace-nowrap text-[#4b5563]">{formatEta(result.durationSec, now)}</span>
      {/* 좁은 폭에서 통행료가 길면 "통행료 …" 덩어리째 다음 줄로 */}
      <span className="flex flex-wrap gap-x-1 text-xs text-[#4b5563] tabular-nums">
        <span className="whitespace-nowrap">{formatDistance(result.distanceM)} ·</span>
        <span className="whitespace-nowrap">통행료 {formatWon(result.tollFare)}</span>
      </span>
      {badge && <span className="mt-0.5 flex">{badge}</span>}
    </button>
  );
}
