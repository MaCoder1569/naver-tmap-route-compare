"use client";
import RouteCard from "@/components/route/RouteCard";
import { PROVIDER_LABEL, fasterOf } from "@/lib/route/routeFormat";
import type { Provider, RouteResult } from "@/lib/shared/types";

export interface CompareEntry {
  provider: Provider;
  result?: RouteResult;
  error?: string;
  loading?: boolean;
  /** 두 회사 옵션이 다를 때 회사 이름 옆에 붙이는 옵션 이름 */
  optionLabel?: string;
}

export interface CompareBarProps {
  entries: CompareEntry[];
  highlight: Provider | null;
  onHighlight: (p: Provider | null) => void;
  now?: Date;
}

/**
 * 경로 카드 1~2장 + "N분 빠름" 배지. 카드를 누르면 그 경로를 강조, 다시 누르면 해제.
 * 한쪽만 실패하면 된 쪽 카드만 크게 두고, 실패한 쪽은 아래 한 줄로만 알린다 (2026-11-26 사용자: 되는 것만 보이게).
 */
export default function CompareBar({ entries, highlight, onHighlight, now }: CompareBarProps) {
  const done = entries.map((e) => e.result).filter((r): r is RouteResult => Boolean(r));
  const faster = fasterOf(done);
  const failed = entries.filter((e) => !e.result && !e.loading && e.error);
  // 된 쪽이 있으면 실패 카드는 빼고 한 줄 안내로
  const cards = done.length > 0 && failed.length > 0 ? entries.filter((e) => !failed.includes(e)) : entries;
  return (
    <div className="flex flex-col gap-1.5">
      <div className={`grid gap-2 ${cards.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {cards.map((e) => (
          <RouteCard
            key={e.provider}
            {...e}
            now={now}
            fasterBy={faster?.provider === e.provider ? faster.minutes : undefined}
            highlighted={highlight === e.provider}
            dimmed={highlight !== null && highlight !== e.provider}
            onSelect={() => onHighlight(highlight === e.provider ? null : e.provider)}
          />
        ))}
      </div>
      {cards.length < entries.length && (
        <p role="status" className="px-1 text-xs text-[#6b7280]">
          {failed.map((e) => `${PROVIDER_LABEL[e.provider]} 경로를 불러오지 못했어요 (${e.error})`).join(" · ")}
        </p>
      )}
    </div>
  );
}
