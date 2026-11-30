"use client";
import type { ReactNode } from "react";
import { PROVIDER_COLORS } from "@/lib/shared/config";
import { PROVIDER_LABEL, formatWon } from "@/lib/route/routeFormat";
import { FUEL_LABEL, alongLabel, priceOf, type StationItem } from "@/lib/station/stationView";
import type { FuelType } from "@/lib/shared/types";
import { shortStationName } from "@/lib/station/stationName";

export interface StationPopupProps {
  item: StationItem;
  fuel: FuelType;
  onClose?: () => void;
  /** 경로 대신 보여 줄 위치 문구 (주변 보기: "현재 위치에서 1.4km") */
  note?: string;
  /** 앱 안내 버튼 등 (M9) */
  actions?: ReactNode;
}

export default function StationPopup({ item, fuel, note, onClose, actions }: StationPopupProps) {
  const { station } = item;
  const price = priceOf(station, fuel);
  return (
    <div className="w-64 max-w-[80vw] rounded-2xl bg-white p-3 text-left text-[#111827] shadow-lg ring-1 ring-black/5" role="dialog" aria-label={shortStationName(station.name, station.brand)}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{shortStationName(station.name, station.brand)}</p>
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
      </p>
      <ul className="mt-1 space-y-0.5 text-xs text-[#4b5563]">
        {item.providers.map((p) => (
          <li key={p} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PROVIDER_COLORS[p] }} aria-hidden />
            {PROVIDER_LABEL[p]} 경로 {alongLabel(item.along[p] ?? 0)}
          </li>
        ))}
      </ul>
      {note && <p className="mt-1 text-xs text-[#4b5563]">{note}</p>}
      {actions && <div className="mt-2 flex flex-col gap-1.5">{actions}</div>}
    </div>
  );
}
