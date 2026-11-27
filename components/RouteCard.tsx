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

  const head = (
    <span className="flex items-center gap-1.5 text-sm font-semibold">
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      {label}
      {optionLabel && <span className="ml-1 min-w-0 truncate font-medium" style={{ color }}>{optionLabel}</span>}
      {fasterBy ? (
        <span className="ml-auto rounded-full px-2 py-0.5 text-xs font-semibold text-white" style={{ backgroundColor: color }}>
          {fasterBy}분 빠름
        </span>
      ) : null}
    </span>
  );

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
      <span className="text-xs text-[#4b5563]">{formatEta(result.durationSec, now)}</span>
      <span className="text-xs text-[#4b5563] tabular-nums">
        {formatDistance(result.distanceM)} · 통행료 {formatWon(result.tollFare)}
      </span>
    </button>
  );
}
