"use client";
/** 네이버지도 / TMAP 앱으로 길안내 넘기기 (DESIGN F6). */
import { useState } from "react";
import { createPortal } from "react-dom";
import { PROVIDER_COLORS } from "@/lib/shared/config";
import { APP_NAME, openRouteInApp, tmapDropsVias, type RouteLink } from "@/lib/route/deeplink";
import type { Provider } from "@/lib/shared/types";

export type OpenApp = (app: Provider, link: RouteLink) => void;

export const browserOpenApp: OpenApp = (app, link) => {
  openRouteInApp(app, link, {
    ua: navigator.userAgent,
    host: window.location.host,
    navigate: (url) => {
      window.location.href = url;
    },
    isHidden: () => document.hidden,
    setTimer: (fn, ms) => {
      setTimeout(fn, ms);
    },
  });
};

export interface AppLinksProps {
  providers: Provider[];
  link: RouteLink;
  open?: OpenApp;
  size?: "md" | "sm";
}

// 한 줄씩 끊어 가운데 정렬로 보여 준다 (2026-11-27 사용자)
export const TMAP_NO_VIA_LINES = ["TMAP 앱에는 경유지를 넘길 수 없어요.", "도착지로만 안내됩니다."] as const;

export default function AppLinks({ providers, link, open = browserOpenApp, size = "md" }: AppLinksProps) {
  const h = size === "md" ? "h-11 text-sm" : "h-9 text-[13px]";
  // 경유지가 있을 때 TMAP 연결은 확인을 받고 연다 (2026-11-26 사용자: 화면에 늘 띄우던 안내를 누를 때 팝업으로)
  const [confirming, setConfirming] = useState(false);
  const press = (p: Provider) => {
    if (p === "tmap" && tmapDropsVias(link)) setConfirming(true);
    else open(p, link);
  };
  return (
    <div className="flex flex-col gap-1.5">
      {confirming &&
        typeof document !== "undefined" &&
        // 지도 말풍선 안에서도 화면 전체를 덮게 body 에 띄운다
        createPortal(
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 px-6" onClick={() => setConfirming(false)}>
            <div
              role="dialog"
              aria-modal="true"
              aria-label="TMAP 열기 확인"
              className="w-full max-w-xs rounded-2xl bg-white p-5 text-[#111827] shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <p className="text-center text-[15px] leading-relaxed break-keep">
                {TMAP_NO_VIA_LINES.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
              </p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                {/* 확인이 왼쪽, 취소가 오른쪽 (2026-11-26 사용자) */}
                <button
                  type="button"
                  className="h-11 rounded-xl text-sm font-semibold text-white"
                  style={{ backgroundColor: PROVIDER_COLORS.tmap }}
                  onClick={() => {
                    setConfirming(false);
                    open("tmap", link);
                  }}
                >
                  확인
                </button>
                <button
                  type="button"
                  className="h-11 rounded-xl bg-[#e5e7eb] text-sm font-semibold text-[#374151]"
                  onClick={() => setConfirming(false)}
                >
                  취소
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      <div className={`grid gap-2 ${providers.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {providers.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => press(p)}
            className={`${h} rounded-xl px-2 font-semibold whitespace-nowrap text-white`}
            style={{ backgroundColor: PROVIDER_COLORS[p] }}
          >
            {APP_NAME[p]} 열기
          </button>
        ))}
      </div>
    </div>
  );
}
