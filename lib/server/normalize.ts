/**
 * 공급사 응답 → 공통 모델(RouteResult). 공급사 원본 형태는 이 파일 밖으로 나가지 않는다.
 * 필드는 M1에서 실제 응답(fixtures/)으로 확인한 것만 쓴다.
 */
import { optionIdFromNaverCode, type RouteOptionId } from "@/lib/route/routeOptions";
import { HIGHWAY, OPINET_BRANDS, OPINET_FUEL_CODES, TRAFFIC } from "@/lib/shared/config";
import { katecToWgs84 } from "@/lib/shared/geo";
import type { CongestionLevel, FuelType, LngLat, PathSpan, Place, RouteResult, TrafficSpan } from "@/lib/shared/types";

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
 * 원본 좌표와 "원본 i번째 점에서 시작하는 선분의 혼잡도"를 받아,
 * 연속 중복 점을 뺀 경로와 그 경로 인덱스 기준의 혼잡 구간을 만든다.
 */
export function buildPathWithTraffic(
  raw: LngLat[],
  segLevel: (CongestionLevel | undefined)[],
): { path: LngLat[]; traffic: TrafficSpan[] } {
  const path: LngLat[] = [];
  const level: (CongestionLevel | undefined)[] = [];
  raw.forEach((p, i) => {
    const last = path[path.length - 1];
    if (last && last[0] === p[0] && last[1] === p[1]) {
      // 길이 0인 선분은 버리고, 이 점에서 이어지는 선분의 혼잡도를 앞 점에 붙인다
      level[path.length - 1] = segLevel[i];
      return;
    }
    path.push([p[0], p[1]]);
    level.push(segLevel[i]);
  });
  const traffic: TrafficSpan[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const lv = level[i];
    if (!lv) continue;
    const prev = traffic[traffic.length - 1];
    if (prev && prev.to === i && prev.level === lv) prev.to = i + 1;
    else traffic.push({ from: i, to: i + 1, level: lv });
  }
  return { path, traffic };
}

/** 원본 선분마다 표시(true)를 받아, 연속 중복 점을 뺀 경로 인덱스 기준 구간으로 (buildPathWithTraffic 과 같은 규칙) */
export function flagSpans(raw: LngLat[], segFlag: boolean[]): PathSpan[] {
  return buildPathWithTraffic(raw, segFlag.map((f) => (f ? "jam" : undefined))).traffic.map(({ from, to }) => ({ from, to }));
}

function levelFrom(map: Record<number, CongestionLevel>, v: unknown): CongestionLevel | undefined {
  return typeof v === "number" ? map[v] : undefined;
}

/** 네이버 section[] (pointIndex, pointCount, congestion) → 선분별 혼잡도 */
function naverSegmentLevels(section: unknown, pointCount: number): (CongestionLevel | undefined)[] {
  const seg: (CongestionLevel | undefined)[] = new Array(pointCount).fill(undefined);
  if (!Array.isArray(section)) return seg;
  for (const s of section) {
    if (!isRecord(s)) continue;
    const lv = levelFrom(TRAFFIC.naverCongestion, s.congestion);
    const start = optNum(s.pointIndex);
    const count = optNum(s.pointCount);
    if (!lv || start === undefined || count === undefined) continue;
    // 점 start ~ start+count-1 을 잇는 선분들
    for (let i = start; i < Math.min(start + count - 1, pointCount - 1); i++) seg[i] = lv;
  }
  return seg;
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
    const { summary, path, section, guide } = list[0] as Record<string, unknown>;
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
      ...naverPath(path, section, guide),
    });
  }
  return results;
}

function naverPath(path: unknown[], section: unknown, guide: unknown): Pick<RouteResult, "path" | "traffic" | "highways"> {
  // section 인덱스는 원본 path 기준이라, 잘못된 좌표가 섞여 있으면 혼잡도·고속도로 구간은 버린다
  if (!path.every(isLngLat)) return { path: dedupeConsecutive(path.filter(isLngLat)) };
  const built = buildPathWithTraffic(path, naverSegmentLevels(section, path.length));
  const highways = flagSpans(path, naverHighwaySegments(section, guide, path.length));
  return {
    path: built.path,
    ...(built.traffic.length ? { traffic: built.traffic } : {}),
    ...(highways.length ? { highways } : {}),
  };
}

/**
 * 고속도로 선분: 이름이 고속도로인 section + guide 의 "고속도로 진입"~다음 "고속도로 출구"(없으면 끝까지).
 * section 은 주요 도로만 담아 수도권제1순환 같은 구간이 빠지므로 guide 로 보완한다.
 */
function naverHighwaySegments(section: unknown, guide: unknown, pointCount: number): boolean[] {
  const seg: boolean[] = new Array(pointCount).fill(false);
  const mark = (from: number, to: number) => {
    for (let i = Math.max(0, from); i < Math.min(to, pointCount - 1); i++) seg[i] = true;
  };
  if (Array.isArray(section)) {
    for (const s of section) {
      if (!isRecord(s) || typeof s.name !== "string" || !HIGHWAY.naverSectionName.test(s.name)) continue;
      const start = optNum(s.pointIndex);
      const count = optNum(s.pointCount);
      if (start === undefined || count === undefined) continue;
      mark(start, start + count - 1);
    }
  }
  if (Array.isArray(guide)) {
    let enteredAt: number | undefined;
    for (const g of guide) {
      if (!isRecord(g) || typeof g.instructions !== "string") continue;
      const at = optNum(g.pointIndex);
      if (at === undefined) continue;
      if (enteredAt === undefined && HIGHWAY.naverGuideEnter.test(g.instructions)) enteredAt = at;
      else if (enteredAt !== undefined && HIGHWAY.naverGuideExit.test(g.instructions)) {
        mark(enteredAt, at);
        enteredAt = undefined;
      }
    }
    if (enteredAt !== undefined) mark(enteredAt, pointCount - 1);
  }
  return seg;
}

/**
 * TMAP feature 를 순서대로 보며 선(LineString)이 고속도로·자동차전용도로인지 정한다 (HIGHWAY 주석).
 * - roadType 0·1 이면 고속도로
 * - 방향 안내(117·118, "…앞" 지점 제외)로 들어간 국도·지방도는, 그 이름이 이어지는 동안 자동차전용도로로 본다.
 *   JC 가 아니면 일반도로에서 올라탈 때만 (고속도로를 나와 갈래 길로 내려가는 건 일반도로)
 * - 다른 이름의 도로로 바뀌거나 교차로 회전 안내가 나오면 끝
 */
class TmapRampTracker {
  private prevHighway = false;
  private road: string | undefined;

  point(p: Record<string, unknown>): void {
    const name = typeof p.name === "string" ? p.name.trim() : "";
    const turn = p.turnType;
    const next = typeof p.nextRoadName === "string" ? p.nextRoadName : undefined;
    // 이미 자동차전용도로로 보고 있는 길을 그대로 이어 가는 방향 안내는 새 진입이 아니다
    if (this.road !== undefined && next === this.road && !(typeof turn === "number" && HIGHWAY.tmapIntersectionTurnTypes.includes(turn))) return;
    if (typeof turn === "number" && HIGHWAY.tmapRampTurnTypes.includes(turn) && !HIGHWAY.tmapNotRampName.test(name)) {
      const junction = HIGHWAY.tmapJunctionName.test(name);
      this.road = junction || !this.prevHighway ? next : undefined;
      return;
    }
    if (typeof turn === "number" && HIGHWAY.tmapIntersectionTurnTypes.includes(turn)) this.road = undefined;
    else if (next !== undefined && next !== this.road) this.road = undefined;
  }

  line(p: Record<string, unknown>): boolean {
    const roadType = p.roadType;
    const name = typeof p.name === "string" ? p.name : undefined;
    const isHighway = typeof roadType === "number" && HIGHWAY.tmapRoadTypes.includes(roadType);
    if (this.road !== undefined && name !== this.road) this.road = undefined;
    const controlled =
      this.road !== undefined && typeof roadType === "number" && roadType <= HIGHWAY.tmapRampMaxRoadType;
    this.prevHighway = isHighway || controlled;
    return isHighway || controlled;
  }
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
  const seg: (CongestionLevel | undefined)[] = [];
  const highway: boolean[] = [];
  const ramp = new TmapRampTracker();
  for (const f of features) {
    if (isRecord(f) && isRecord(f.geometry) && f.geometry.type === "Point" && isRecord(f.properties)) ramp.point(f.properties);
    if (!isRecord(f) || !isRecord(f.geometry) || f.geometry.type !== "LineString") continue;
    // 경유지가 있으면 도착(E) 뒤에 "경유지와 연결된 가상의 라인"(index 없음, 경유지 좌표 → 도로 위 점)이 붙어 온다.
    // 경로가 아니므로 뺀다 (2026-11-26 실응답 확인, 안 빼면 도착지에서 경유지로 직선이 그려졌다)
    if (isRecord(f.properties) && typeof f.properties.index !== "number") continue;
    const line = f.geometry.coordinates;
    if (!Array.isArray(line)) continue;
    const valid = line.every(isLngLat);
    const pts = line.filter(isLngLat);
    coords.push(...pts);
    const lv: (CongestionLevel | undefined)[] = new Array(pts.length).fill(undefined);
    // traffic: [시작 index, 끝 index, 혼잡도, 속도] — feature 안 좌표 기준 (TRAFFIC 주석 참고)
    const traffic = f.geometry.traffic;
    if (valid && Array.isArray(traffic)) {
      for (const t of traffic) {
        if (!Array.isArray(t)) continue;
        const [from, to, c] = t;
        const level = levelFrom(TRAFFIC.tmapCongestion, c);
        if (!level || typeof from !== "number" || typeof to !== "number") continue;
        for (let i = Math.max(0, from); i < Math.min(to, pts.length - 1); i++) lv[i] = level;
      }
    }
    seg.push(...lv);
    highway.push(...new Array(pts.length).fill(ramp.line(isRecord(f.properties) ? f.properties : {})));
  }
  if (coords.length < 2) throw new ProviderResponseError("TMAP 응답에 경로 좌표가 없습니다.");
  const built = buildPathWithTraffic(coords, seg);
  // feature 의 마지막 점 → 다음 feature 첫 점 선분은 다음 feature 쪽 표시를 따른다 (같은 좌표면 길이 0이라 버려짐)
  const highways = flagSpans(coords, highway);

  return {
    provider: "tmap",
    option,
    durationSec: num(p.totalTime, "totalTime"),
    distanceM: num(p.totalDistance, "totalDistance"),
    tollFare: num(p.totalFare, "totalFare"),
    taxiFare: optNum(p.taxiFare),
    path: built.path,
    ...(built.traffic.length ? { traffic: built.traffic } : {}),
    ...(highways.length ? { highways } : {}),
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

/** 현재 위치 좌표에서 찾은 이름 (출발칸 표시용) */
export interface ReverseGeocodeResult {
  name: string;
  address: string;
}

/**
 * TMAP 리버스 지오코딩 → 이름·주소. 건물명(예: 아파트 단지명)이 있으면 그것을, 없으면 도로명 주소,
 * 그것도 없으면 동 이름을 쓴다. 쓸 만한 값이 없으면 null (화면은 "현재 위치" 그대로).
 * 응답 필드(addressInfo.buildingName·roadName·buildingIndex·legalDong·adminDong·bunji·city_do·gu_gun)는
 * 공식 문서 기준이고 실제 응답으로는 아직 확인 전이다 (DESIGN 8장).
 */
export function normalizeReverseGeocode(raw: unknown | null): ReverseGeocodeResult | null {
  if (raw === null) return null;
  const info = (raw as { addressInfo?: unknown })?.addressInfo;
  if (!isRecord(info)) throw new ProviderResponseError("TMAP 리버스 지오코딩 응답 형식이 올바르지 않습니다.");
  const str = (k: string) => (typeof info[k] === "string" ? (info[k] as string).trim() : "");
  const area = [str("city_do"), str("gu_gun")].filter(Boolean).join(" ");
  const buildNo = str("buildingIndex");
  const road = [str("roadName"), buildNo && buildNo !== "0" ? buildNo : ""].filter(Boolean).join(" ");
  const dong = str("legalDong") || str("adminDong");
  const jibun = [dong, str("bunji")].filter(Boolean).join(" ");
  const name = str("buildingName") || road || jibun;
  if (!name) return null;
  const address = [area, road || jibun].filter(Boolean).join(" ");
  return { name, address: address === name ? "" : address };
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

/** ITS CCTV 한 곳 (경로 판정 전) */
export interface ItsCctv {
  name: string;
  lng: number;
  lat: number;
  url: string;
  format: string;
}

/**
 * 국가교통정보센터 cctvInfo 응답 → CCTV 목록.
 * 2026-12-09 실제 응답 확인: response.{coordtype,data,datacount}, 행 필드 cctvname·cctvurl·cctvformat·coordx·coordy 등(소문자). 필드(cctvname, cctvurl, cctvformat, coordx, coordy)를 쓰고,
 * 예전 문서처럼 대문자 필드로 와도 읽는다. 목록은 response.data 또는 data 에 있고, 한 곳이면 배열이 아닐 수 있다고 본다.
 * 좌표·주소가 없는 항목은 버린다. 키를 받으면 scripts/check-its.sh 로 실제 응답을 확인해 이 함수를 맞춘다.
 */
export function normalizeItsCctv(raw: unknown): ItsCctv[] {
  if (!isRecord(raw)) throw new ProviderResponseError("국가교통정보센터 응답 형식이 올바르지 않습니다.");
  const container = isRecord(raw.response) ? raw.response : raw;
  const data = container.data;
  if (data === undefined || data === null || data === "") return [];
  const rows = Array.isArray(data) ? data : [data];
  const out: ItsCctv[] = [];
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const field = (name: string) => row[name] ?? row[name.toUpperCase()];
    const lng = Number(field("coordx"));
    const lat = Number(field("coordy"));
    const url = String(field("cctvurl") ?? "").trim();
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || !url) continue;
    out.push({
      name: String(field("cctvname") ?? "").trim() || "이름 없는 CCTV",
      lng,
      lat,
      url,
      format: String(field("cctvformat") ?? "").trim(),
    });
  }
  return out;
}
