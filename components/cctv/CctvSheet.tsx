"use client";
/** 누른 CCTV 영상과 이전·다음 (화면 아래에 붙는 시트) */
import { useEffect } from "react";
import CctvPlayer from "@/components/cctv/CctvPlayer";
import { CameraIcon } from "@/components/cctv/CctvToggle";
import { CCTV_DELAY_NOTE, CCTV_SOURCE, ROAD_TYPE_LABEL } from "@/lib/cctv/cctvView";
import { PROVIDER_COLORS } from "@/lib/shared/config";
import { PROVIDER_LABEL } from "@/lib/route/routeFormat";
import { alongLabel } from "@/lib/station/stationView";
import type { Cctv } from "@/lib/shared/types";

export interface CctvSheetProps {
  cctvs: Cctv[];
  selectedId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

export default function CctvSheet({ cctvs, selectedId, onSelect, onClose }: CctvSheetProps) {
  const index = cctvs.findIndex((c) => c.id === selectedId);
  const cctv = cctvs[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!cctv) return null;
  const prev = cctvs[index - 1];
  const next = cctvs[index + 1];
  const nav = "flex h-9 items-center rounded-full border border-[#e5e7eb] px-3 text-sm font-semibold disabled:text-[#d1d5db]";

  return (
    <section
      role="dialog"
      aria-label="CCTV 영상"
      className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] max-w-xl flex-col gap-2 overflow-y-auto rounded-t-2xl bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-4px_24px_rgba(0,0,0,0.18)]"
    >
      <div className="flex items-start gap-2">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#374151] text-white">
          <CameraIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-bold text-[#111827]">{cctv.name}</h2>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-[#6b7280]">
            <span>{ROAD_TYPE_LABEL[cctv.roadType]}</span>
            <span aria-hidden>·</span>
            <span>{alongLabel(cctv.distAlongRouteM)}</span>
            {cctv.providers.map((p) => (
              <span key={p} className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: PROVIDER_COLORS[p] }} aria-hidden />
                {PROVIDER_LABEL[p]}
              </span>
            ))}
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="CCTV 닫기" className="-mt-1 -mr-1 h-9 w-9 shrink-0 rounded-full text-xl text-[#6b7280]">
          ×
        </button>
      </div>
      {/* 가로 모드처럼 낮은 화면에서도 닫기 버튼이 보이게 영상 높이를 화면의 40% 로 제한 */}
      <div className="mx-auto w-full max-w-[calc(40dvh*16/9)] shrink-0">
        <CctvPlayer key={cctv.id} cctv={cctv} />
      </div>
      <p className="text-[11px] text-[#6b7280]">
        {CCTV_DELAY_NOTE} · 출처 {CCTV_SOURCE}
      </p>
      <div className="flex items-center justify-between">
        <button type="button" className={nav} disabled={!prev} onClick={() => prev && onSelect(prev.id)}>
          ◀ 이전
        </button>
        <span className="text-sm text-[#4b5563] tabular-nums">
          {index + 1} / {cctvs.length}
        </span>
        <button type="button" className={nav} disabled={!next} onClick={() => next && onSelect(next.id)}>
          다음 ▶
        </button>
      </div>
    </section>
  );
}
