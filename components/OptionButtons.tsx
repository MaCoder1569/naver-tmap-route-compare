"use client";
/** 경로 옵션 버튼 줄 (DESIGN F2-1). lib/routeOptions.ts 에서 자동으로 만든다. */
import { PROVIDER_COLORS } from "@/lib/config";
import { ROUTE_OPTIONS, groupOptionsByScope, type OptionScope, type RouteOptionDef, type RouteOptionId } from "@/lib/routeOptions";

const ROW_LABEL: Record<OptionScope, string> = { both: "같이 비교", naver: "네이버만", tmap: "TMAP만" };
const ROW_COLOR: Record<OptionScope, string> = { both: "#111827", naver: PROVIDER_COLORS.naver, tmap: PROVIDER_COLORS.tmap };

export interface OptionButtonsProps {
  selected: RouteOptionId;
  onSelect: (id: RouteOptionId) => void;
  /** 불러오는 중인 옵션 */
  loading?: (id: RouteOptionId) => boolean;
  options?: readonly RouteOptionDef[];
}

export default function OptionButtons({ selected, onSelect, loading = () => false, options = ROUTE_OPTIONS }: OptionButtonsProps) {
  const groups = groupOptionsByScope(options);
  return (
    <div className="flex flex-col gap-2" role="group" aria-label="경로 옵션">
      {(["both", "naver", "tmap"] as const)
        .filter((scope) => groups[scope].length > 0)
        .map((scope) => (
          <div key={scope} className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-xs font-semibold" style={{ color: ROW_COLOR[scope] }}>
              {ROW_LABEL[scope]}
            </span>
            <div className="-mx-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto px-1 py-0.5 [scrollbar-width:none]">
              {groups[scope].map((o) => {
                const on = o.id === selected;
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
          </div>
        ))}
    </div>
  );
}
