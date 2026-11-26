/**
 * 공급사 응답 → 공통 모델(RouteResult). 공급사 원본 형태는 이 파일 밖으로 나가지 않는다.
 * 필드는 M1에서 실제 응답(fixtures/)으로 확인한 것만 쓴다.
 */
import { optionIdFromNaverCode, type RouteOptionId } from "@/lib/routeOptions";
import { OPINET_BRANDS, OPINET_FUEL_CODES } from "@/lib/config";
import { katecToWgs84 } from "@/lib/geo";
import type { FuelType, LngLat, Place, RouteResult } from "@/lib/types";

export class ProviderResponseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProviderResponseError";
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function num(v: unknown, field: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ProviderResponseError(`응답 필드 ${field} 가 숫자가 아닙니다.`);
  }
  return v;
}

function optNum(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function isLngLat(v: unknown): v is LngLat {
  return Array.isArray(v) && v.length >= 2 && typeof v[0] === "number" && typeof v[1] === "number";
}

/** 연속으로 같은 좌표는 하나로 합친다 (TMAP은 구간 끝점과 다음 구간 시작점이 겹침) */
export function dedupeConsecutive(path: LngLat[]): LngLat[] {
  const out: LngLat[] = [];
  for (const p of path) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push([p[0], p[1]]);
  }
  return out;
}

/**
 * 네이버 Directions 5 응답 → 옵션별 RouteResult.
 * `code` 가 0이 아니면 에러. duration 은 ms → s.
 */
export function normalizeNaver(raw: unknown): RouteResult[] {
  if (!isRecord(raw)) throw new ProviderResponseError("네이버 응답 형식이 올바르지 않습니다.");
  if (raw.code !== 0) {
    throw new ProviderResponseError(`네이버 경로 탐색 실패 (code ${String(raw.code)}): ${String(raw.message ?? "")}`);
  }
  if (!isRecord(raw.route)) throw new ProviderResponseError("네이버 응답에 route 가 없습니다.");

  const results: RouteResult[] = [];
  for (const [code, list] of Object.entries(raw.route)) {
    const option = optionIdFromNaverCode(code);
    if (!option || !Array.isArray(list) || !isRecord(list[0])) continue;
    const { summary, path } = list[0] as Record<string, unknown>;
    if (!isRecord(summary) || !Array.isArray(path)) {
      throw new ProviderResponseError(`네이버 ${code} 응답에 summary/path 가 없습니다.`);
    }
    results.push({
      provider: "naver",
      option,
      durationSec: Math.round(num(summary.duration, "summary.duration") / 1000),
      distanceM: num(summary.distance, "summary.distance"),
      tollFare: num(summary.tollFare, "summary.tollFare"),
      fuelPrice: optNum(summary.fuelPrice),
      taxiFare: optNum(summary.taxiFare),
      path: dedupeConsecutive(path.filter(isLngLat)),
    });
  }
  return results;
}

/** TMAP 자동차 경로 응답(GeoJSON) → RouteResult. 시간은 이미 초. */
export function normalizeTmap(raw: unknown, option: RouteOptionId): RouteResult {
  if (!isRecord(raw) || !Array.isArray(raw.features) || raw.features.length === 0) {
    throw new ProviderResponseError("TMAP 응답에 features 가 없습니다.");
  }
  const features = raw.features as unknown[];
  const first = features[0];
  if (!isRecord(first) || !isRecord(first.properties)) {
    throw new ProviderResponseError("TMAP 응답에 요약 정보가 없습니다.");
  }
  const p = first.properties;

  const coords: LngLat[] = [];
  for (const f of features) {
    if (!isRecord(f) || !isRecord(f.geometry) || f.geometry.type !== "LineString") continue;
    const line = f.geometry.coordinates;
    if (Array.isArray(line)) coords.push(...line.filter(isLngLat));
  }
  if (coords.length < 2) throw new ProviderResponseError("TMAP 응답에 경로 좌표가 없습니다.");

  return {
    provider: "tmap",
    option,
    durationSec: num(p.totalTime, "totalTime"),
    distanceM: num(p.totalDistance, "totalDistance"),
    tollFare: num(p.totalFare, "totalFare"),
    taxiFare: optNum(p.taxiFare),
    path: dedupeConsecutive(coords),
  };
}

/**
 * TMAP POI 검색 응답 → Place[]. 결과 없음(204)은 null 로 들어온다.
 * 좌표는 길안내에 쓰는 입구 좌표(frontLat/frontLon, 문자열)를 쓴다.
 */
export function normalizePois(raw: unknown | null): Place[] {
  if (raw === null) return [];
  const poi = (raw as { searchPoiInfo?: { pois?: { poi?: unknown } } })?.searchPoiInfo?.pois?.poi;
  if (!Array.isArray(poi)) throw new ProviderResponseError("TMAP 장소 검색 응답 형식이 올바르지 않습니다.");

  const places: Place[] = [];
  for (const p of poi) {
    if (!isRecord(p)) continue;
    const lng = Number(p.frontLon);
    const lat = Number(p.frontLat);
    if (typeof p.name !== "string" || !Number.isFinite(lng) || !Number.isFinite(lat)) continue;
    const area = [p.upperAddrName, p.middleAddrName, p.lowerAddrName].filter((v) => typeof v === "string" && v).join(" ");
    const road = [p.roadName, p.firstBuildNo].filter((v) => typeof v === "string" && v && v !== "0").join(" ");
    places.push({
      id: String(p.id ?? `${p.name}-${lng}-${lat}`),
      name: p.name,
      address: [area, road].filter(Boolean).join(" · "),
      lng,
      lat,
    });
  }
  return places;
}

/** 오피넷 aroundAll 한 건 (경로 거리 계산 전) */
export interface OpinetStation {
  id: string;
  name: string;
  brand: string;
  lng: number;
  lat: number;
  price: number;
}

/** 오피넷 aroundAll.do 응답 → 주유소 목록 (KATEC → WGS84) */
export function normalizeOpinetAround(raw: unknown): OpinetStation[] {
  const oil = (raw as { RESULT?: { OIL?: unknown } })?.RESULT?.OIL;
  if (!Array.isArray(oil)) throw new ProviderResponseError("오피넷 응답 형식이 올바르지 않습니다.");
  const out: OpinetStation[] = [];
  for (const o of oil as Record<string, unknown>[]) {
    const x = Number(o.GIS_X_COOR);
    const y = Number(o.GIS_Y_COOR);
    const price = Number(o.PRICE);
    if (!o.UNI_ID || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    const [lng, lat] = katecToWgs84([x, y]);
    const code = String(o.POLL_DIV_CD ?? "");
    out.push({
      id: String(o.UNI_ID),
      name: String(o.OS_NM ?? "").trim(),
      brand: OPINET_BRANDS[code] ?? code,
      lng,
      lat,
      price: Number.isFinite(price) && price > 0 ? price : NaN,
    });
  }
  return out;
}

export interface AvgFuelPrice {
  /** 원/L */
  price: number;
  /** 전일 대비 (원) */
  diff: number;
}

export interface NationalAvgPrice {
  /** 기준일 YYYY-MM-DD */
  date: string;
  prices: Partial<Record<FuelType, AvgFuelPrice>>;
}

/** 오피넷 avgAllPrice.do 응답 → 유종별 전국 평균가 (등유 등 앱에서 안 쓰는 유종은 버림) */
export function normalizeOpinetAvg(raw: unknown): NationalAvgPrice {
  const oil = (raw as { RESULT?: { OIL?: unknown } })?.RESULT?.OIL;
  if (!Array.isArray(oil)) throw new ProviderResponseError("오피넷 응답 형식이 올바르지 않습니다.");
  const byCode = new Map(Object.entries(OPINET_FUEL_CODES).map(([fuel, code]) => [code as string, fuel as FuelType]));
  const prices: Partial<Record<FuelType, AvgFuelPrice>> = {};
  let date = "";
  for (const o of oil as Record<string, unknown>[]) {
    const fuel = byCode.get(String(o.PRODCD ?? ""));
    const price = Number(o.PRICE);
    if (!fuel || !Number.isFinite(price) || price <= 0) continue;
    const diff = Number(String(o.DIFF ?? "0").trim());
    prices[fuel] = { price, diff: Number.isFinite(diff) ? diff : 0 };
    const d = String(o.TRADE_DT ?? "");
    if (/^\d{8}$/.test(d)) date = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
  }
  if (Object.keys(prices).length === 0) throw new ProviderResponseError("오피넷 평균가가 비어 있습니다.");
  return { date, prices };
}
