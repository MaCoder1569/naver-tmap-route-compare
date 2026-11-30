/** 네이버지도 / TMAP 길안내 딥링크 (DESIGN 3.6). 스킴·패키지는 lib/shared/config.ts DEEPLINK 에서만. */
import { DEEPLINK } from "@/lib/shared/config";
import type { Provider } from "@/lib/shared/types";

export interface LinkPoint {
  name: string;
  lng: number;
  lat: number;
}

export interface RouteLink {
  /** 없으면 앱이 현재 위치에서 출발 */
  start?: LinkPoint;
  destination: LinkPoint;
  /** 검색한 경유지 (순서대로) */
  vias?: LinkPoint[];
  /** 들를 곳 하나 (주유소 들르기) */
  via?: LinkPoint;
  /** via 를 vias 의 몇 번째 자리에 넣을지 (그 앞에 있는 경유지 수). 없으면 맨 뒤 */
  viaIndex?: number;
}

/**
 * 네이버 앱에 넘길 경유지 목록과 도착지.
 * 주유소(via)는 경로상 위치 순서대로 경유지 사이에 넣고, 앱 한도(v1~v5)를 넘으면 주유소를 도착지로 한다(그 앞 경유지까지만).
 */
export function naverStops({ destination, vias = [], via, viaIndex }: RouteLink): { vias: LinkPoint[]; destination: LinkPoint } {
  const max = DEEPLINK.naver.maxVias;
  if (!via) return { vias: vias.slice(0, max), destination };
  const at = Math.max(0, Math.min(viaIndex ?? vias.length, vias.length));
  const all = [...vias.slice(0, at), via, ...vias.slice(at)];
  if (all.length <= max) return { vias: all, destination };
  return { vias: vias.slice(0, Math.min(at, max)), destination: via };
}

/** TMAP 앱은 경유지를 받지 못해 검색한 경유지가 빠진다 */
export function tmapDropsVias(link: RouteLink): boolean {
  return (link.vias?.length ?? 0) > 0;
}

const fix = (n: number) => n.toFixed(7).replace(/0+$/, "").replace(/\.$/, "");

function query(params: [string, string][]): string {
  return params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&");
}

/** nmap://route/car?slat&slng&sname&dlat&dlng&dname[&v1lat&v1lng&v1name … v5]&appname */
export function naverRouteUrl(link: RouteLink, appname: string): string {
  const { start } = link;
  const { vias, destination } = naverStops(link);
  const p: [string, string][] = [];
  if (start) p.push(["slat", fix(start.lat)], ["slng", fix(start.lng)], ["sname", start.name]);
  p.push(["dlat", fix(destination.lat)], ["dlng", fix(destination.lng)], ["dname", destination.name]);
  vias.forEach((v, i) => p.push([`v${i + 1}lat`, fix(v.lat)], [`v${i + 1}lng`, fix(v.lng)], [`v${i + 1}name`, v.name]));
  p.push(["appname", appname]);
  return `${DEEPLINK.naver.url}?${query(p)}`;
}

/**
 * tmap://route?goalname&goalx&goaly[&startname&startx&starty] (x=경도, y=위도).
 * TMAP 은 URL Scheme 경유지를 지원하지 않아(알려진 파라미터 없음) 들를 곳(via)이 있으면 그 지점을 목적지로 안내하고,
 * 검색한 경유지(vias)는 넘기지 못한다(화면에 짧게 알린다).
 */
export function tmapRouteUrl({ start, destination, via }: RouteLink): string {
  const goal = via ?? destination;
  const p: [string, string][] = [["goalname", goal.name], ["goalx", fix(goal.lng)], ["goaly", fix(goal.lat)]];
  if (start) p.push(["startname", start.name], ["startx", fix(start.lng)], ["starty", fix(start.lat)]);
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
