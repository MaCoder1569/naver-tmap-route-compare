/** 네이버지도 / TMAP 길안내 딥링크 (DESIGN 3.6). 스킴·패키지는 lib/config.ts DEEPLINK 에서만. */
import { DEEPLINK } from "@/lib/config";
import type { Provider } from "@/lib/types";

export interface LinkPoint {
  name: string;
  lng: number;
  lat: number;
}

export interface RouteLink {
  /** 없으면 앱이 현재 위치에서 출발 */
  start?: LinkPoint;
  destination: LinkPoint;
  /** 경유지 (주유소 들르기) */
  via?: LinkPoint;
}

const fix = (n: number) => n.toFixed(7).replace(/0+$/, "").replace(/\.$/, "");

function query(params: [string, string][]): string {
  return params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

/** nmap://route/car?slat&slng&sname&dlat&dlng&dname[&v1lat&v1lng&v1name]&appname */
export function naverRouteUrl({ start, destination, via }: RouteLink, appname: string): string {
  const p: [string, string][] = [];
  if (start) p.push(["slat", fix(start.lat)], ["slng", fix(start.lng)], ["sname", start.name]);
  p.push(["dlat", fix(destination.lat)], ["dlng", fix(destination.lng)], ["dname", destination.name]);
  if (via) p.push(["v1lat", fix(via.lat)], ["v1lng", fix(via.lng)], ["v1name", via.name]);
  p.push(["appname", appname]);
  return `${DEEPLINK.naver.url}?${query(p)}`;
}

/** tmap://route?rGoName&rGoX&rGoY[&rStName&rStX&rStY][&rV1Name&rV1X&rV1Y] (X=경도, Y=위도) */
export function tmapRouteUrl({ start, destination, via }: RouteLink): string {
  const p: [string, string][] = [["rGoName", destination.name], ["rGoX", fix(destination.lng)], ["rGoY", fix(destination.lat)]];
  if (start) p.push(["rStName", start.name], ["rStX", fix(start.lng)], ["rStY", fix(start.lat)]);
  if (via) p.push(["rV1Name", via.name], ["rV1X", fix(via.lng)], ["rV1Y", fix(via.lat)]);
  return `${DEEPLINK.tmap.url}?${query(p)}`;
}

/** 안드로이드 intent:// — 앱이 없으면 브라우저가 Play 스토어로 보낸다 (카카오톡 인앱 브라우저 포함) */
export function androidIntentUrl(url: string, app: Provider): string {
  const { scheme, androidPackage } = DEEPLINK[app];
  const rest = url.slice(`${scheme}://`.length);
  return `intent://${rest}#Intent;scheme=${scheme};package=${androidPackage};end`;
}

export type Platform = "android" | "ios" | "desktop";

export function detectPlatform(ua: string): Platform {
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))) return "ios";
  return "desktop";
}

export function routeUrl(app: Provider, link: RouteLink, appname: string): string {
  return app === "naver" ? naverRouteUrl(link, appname) : tmapRouteUrl(link);
}

/** 플랫폼에 맞게 앱을 연다. iOS 는 앱이 안 열려 화면이 그대로면 스토어로. */
export function openRouteInApp(app: Provider, link: RouteLink, env: { ua: string; host: string; navigate: (url: string) => void; isHidden: () => boolean; setTimer: (fn: () => void, ms: number) => void }): Platform {
  const platform = detectPlatform(env.ua);
  const url = routeUrl(app, link, env.host);
  if (platform === "android") {
    env.navigate(androidIntentUrl(url, app));
  } else {
    env.navigate(url);
    if (platform === "ios") {
      env.setTimer(() => {
        if (!env.isHidden()) env.navigate(DEEPLINK[app].iosStore);
      }, DEEPLINK.storeFallbackMs);
    }
  }
  return platform;
}

export const APP_NAME: Record<Provider, string> = { naver: "네이버지도", tmap: "TMAP" };
