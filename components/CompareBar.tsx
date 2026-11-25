"use client";
import RouteCard from "@/components/RouteCard";
import { fasterOf } from "@/lib/routeFormat";
import type { Provider, RouteResult } from "@/lib/types";

export interface CompareEntry {
  provider: Provider;
  result?: RouteResult;
  error?: string;
  loading?: boolean;
}

export interface CompareBarProps {
  entries: CompareEntry[];
  highlight: Provider | null;
  onHighlight: (p: Provider | null) => void;
  now?: Date;
}

/** 경로 카드 1~2장 + "N분 빠름" 배지. 카드를 누르면 그 경로를 강조, 다시 누르면 해제 */
export default function CompareBar({ entries, highlight, onHighlight, now }: CompareBarProps) {
  const done = entries.map((e) => e.result).filter((r): r is RouteResult => Boolean(r));
  const faster = fasterOf(done);
  return (
    <div className={`grid gap-2 ${entries.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
      {entries.map((e) => (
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
  );
}
