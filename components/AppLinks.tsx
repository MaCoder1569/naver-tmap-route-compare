"use client";
/** 네이버지도 / TMAP 앱으로 길안내 넘기기 (DESIGN F6). */
import { PROVIDER_COLORS } from "@/lib/config";
import { APP_NAME, detectPlatform, openRouteInApp, type RouteLink } from "@/lib/deeplink";
import type { Provider } from "@/lib/types";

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
  /** 주유소 경유 안내 */
  via?: boolean;
  open?: OpenApp;
  size?: "md" | "sm";
}

export default function AppLinks({ providers, link, via = false, open = browserOpenApp, size = "md" }: AppLinksProps) {
  const desktop = typeof navigator !== "undefined" && detectPlatform(navigator.userAgent) === "desktop";
  const h = size === "md" ? "h-11 text-sm" : "h-9 text-[13px]";
  return (
    <div className="flex flex-col gap-1.5">
      <div className={`grid gap-2 ${providers.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {providers.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => open(p, link)}
            className={`${h} rounded-xl px-2 font-semibold whitespace-nowrap text-white`}
            style={{ backgroundColor: PROVIDER_COLORS[p] }}
          >
            {/* 주유소 팝업은 좁아서 짧게 (2026-11-26 사용자) */}
            {via ? `${APP_NAME[p]} 연결` : `${APP_NAME[p]}${p === "naver" ? "로" : "으로"} 안내`}
          </button>
        ))}
      </div>
      {desktop && <p className="text-center text-[11px] text-[#9ca3af]">앱 안내는 휴대폰에서 열려요</p>}
    </div>
  );
}
