"use client";
import type { ReactNode } from "react";
import { PROVIDER_COLORS } from "@/lib/config";
import { PROVIDER_LABEL, formatWon } from "@/lib/routeFormat";
import { FUEL_LABEL, alongLabel, priceOf, type StationItem } from "@/lib/stationView";
import type { FuelType } from "@/lib/types";

export interface StationPopupProps {
  item: StationItem;
  fuel: FuelType;
  fetchedAt?: string;
  cheapestFor?: string[];
  onClose?: () => void;
  /** 앱 안내 버튼 등 (M9) */
  actions?: ReactNode;
}

function timeOf(iso?: string): string | null {
  if (!iso) return null;
  return new Intl.DateTimeFormat("ko-KR", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" }).format(new Date(iso));
}

export default function StationPopup({ item, fuel, fetchedAt, cheapestFor = [], onClose, actions }: StationPopupProps) {
  const { station } = item;
  const price = priceOf(station, fuel);
  const t = timeOf(fetchedAt);
  return (
    <div className="w-64 max-w-[80vw] rounded-2xl bg-white p-3 text-left text-[#111827] shadow-lg ring-1 ring-black/5" role="dialog" aria-label={station.name}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{station.name}</p>
          <p className="text-xs text-[#4b5563]">{station.brand}</p>
        </div>
        {onClose && (
          <button type="button" aria-label="닫기" onClick={onClose} className="-mt-1 -mr-1 flex h-7 w-7 items-center justify-center rounded-full text-[#4b5563] hover:bg-[#f3f4f6]">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
          </button>
        )}
      </div>
      <p className="mt-2 flex items-baseline gap-1.5">
        <span className="text-xs text-[#4b5563]">{FUEL_LABEL[fuel]}</span>
        <span className="text-lg font-bold tabular-nums">{price !== undefined ? formatWon(price) : "가격 정보 없음"}</span>
        {cheapestFor.length > 0 && <span className="rounded bg-[#fef3c7] px-1.5 py-0.5 text-[11px] font-semibold text-[#92400e]">최저가</span>}
      </p>
      <ul className="mt-1 space-y-0.5 text-xs text-[#4b5563]">
        {item.providers.map((p) => (
          <li key={p} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PROVIDER_COLORS[p] }} aria-hidden />
            {PROVIDER_LABEL[p]} 경로 {alongLabel(item.along[p] ?? 0)}
          </li>
        ))}
      </ul>
      {t && <p className="mt-1 text-[11px] text-[#9ca3af]">오피넷 기준 · {t} 조회</p>}
      {actions && <div className="mt-2 flex flex-col gap-1.5">{actions}</div>}
    </div>
  );
}
