"use client";
/** 경로 옵션 버튼 줄 (DESIGN F2-1). lib/routeOptions.ts 에서 자동으로 만든다.
 * 첫 줄은 두 회사 공통 옵션(라벨 없음). 네이버·TMAP 한쪽 옵션 줄은 기본 접힘, 첫 줄 끝 펼침 버튼으로 연다 (2026-11-26 사용자).
 * 한쪽 옵션이 선택돼 있으면 접지 않는다.
 * 공통 옵션은 하나만 눌린다. 한쪽 옵션은 토글이라 네이버·TMAP 줄에서 하나씩 같이 눌릴 수 있다 (2026-11-27 사용자). */
import { useState } from "react";
import { PROVIDER_COLORS } from "@/lib/config";
import { ROUTE_OPTIONS, groupOptionsByScope, hasSingleOption, isOptionOn, type OptionScope, type RouteOptionDef, type RouteOptionId, type RouteSelection } from "@/lib/routeOptions";

const ROW_LABEL: Record<Exclude<OptionScope, "both">, string> = { naver: "네이버", tmap: "TMAP" };
const ROW_COLOR: Record<OptionScope, string> = { both: "#111827", naver: PROVIDER_COLORS.naver, tmap: PROVIDER_COLORS.tmap };

export interface OptionButtonsProps {
  /** 공급사마다 보여 주는 옵션 */
  selection: RouteSelection;
  onSelect: (id: RouteOptionId) => void;
  /** 불러오는 중인 옵션 */
  loading?: (id: RouteOptionId) => boolean;
  options?: readonly RouteOptionDef[];
}

export default function OptionButtons({ selection, onSelect, loading = () => false, options = ROUTE_OPTIONS }: OptionButtonsProps) {
  const groups = groupOptionsByScope(options);
  const [open, setOpen] = useState(false);
  const hasSingle = groups.naver.length + groups.tmap.length > 0;
  const singleSelected = hasSingleOption(selection);
  const expanded = open || singleSelected;
  return (
    <div className="flex flex-col gap-2" role="group" aria-label="경로 옵션">
      {(["both", "naver", "tmap"] as const)
        .filter((scope) => groups[scope].length > 0 && (scope === "both" || expanded))
        .map((scope) => (
          <div key={scope} className="flex items-center gap-2">
            {/* 공통 옵션 줄은 라벨 없이 버튼만 (2026-11-26 사용자) */}
            {scope !== "both" && (
              <span className="w-14 shrink-0 text-xs font-semibold" style={{ color: ROW_COLOR[scope] }}>
                {ROW_LABEL[scope]}
              </span>
            )}
            <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]">
              {groups[scope].map((o) => {
                const on = isOptionOn(selection, o.id);
                const busy = loading(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    aria-pressed={on}
                    aria-busy={busy || undefined}
                    onClick={() => onSelect(o.id)}
                    className="flex h-9 shrink-0 items-center gap-1 rounded-full border px-3.5 text-sm whitespace-nowrap"
                    style={
                      on
                        ? { backgroundColor: ROW_COLOR[scope], borderColor: ROW_COLOR[scope], color: "#fff", fontWeight: 600 }
                        : { borderColor: "#d1d5db", color: "#374151", backgroundColor: "#fff" }
                    }
                  >
                    {o.label}
                    {busy && (
                      <span aria-hidden className="h-3 w-3 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    )}
                  </button>
                );
              })}
            </div>
            {scope === "both" && hasSingle && (
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={expanded ? "네이버·TMAP 옵션 접기" : "네이버·TMAP 옵션 펼치기"}
                disabled={singleSelected}
                onClick={() => setOpen(!expanded)}
                className="ml-auto flex h-9 w-9 shrink-0 items-center justify-center text-[#374151] disabled:opacity-40"
              >
                <svg aria-hidden viewBox="0 0 20 20" className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M5 8l5 5 5-5" />
                </svg>
              </button>
            )}
          </div>
        ))}
    </div>
  );
}
