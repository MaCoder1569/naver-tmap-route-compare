/**
 * 주유소가 정말 "가는 길"인지 공급사 경로로 확인 (STATION_DETOUR 주석, DESIGN 3.3).
 * 경로 위 A(주유소 windowM 앞) → 주유소 → B(windowM 뒤) 경로 길이가 경로의 A~B 길이보다 maxExtraM 넘게 길면 뺀다.
 */
import { along, lineString } from "@turf/turf";
import { STATION_DETOUR } from "@/lib/config";
import type { LngLat, Provider } from "@/lib/types";

/** A → via → B 경로 길이(m)를 공급사에 묻는다 */
export type DetourProbe = (provider: Provider, a: LngLat, via: LngLat, b: LngLat, signal: AbortSignal) => Promise<number>;

export interface DetourWindow {
  a: LngLat;
  b: LngLat;
  /** 경로의 A~B 길이 (m) */
  pathM: number;
}

/** 경로 위 distAlongM 지점 앞뒤 windowM 의 두 점 (출발·도착에서 잘림). totalM 은 경로 전체 길이 */
export function detourWindow(path: LngLat[], distAlongM: number, totalM: number, windowM: number = STATION_DETOUR.windowM): DetourWindow {
  const line = lineString(path);
  const from = Math.max(0, distAlongM - windowM);
  const to = Math.min(totalM, distAlongM + windowM);
  const at = (m: number) => along(line, m, { units: "meters" }).geometry.coordinates as LngLat;
  return { a: at(from), b: at(to), pathM: to - from };
}

/** 확인 결과: true = 가는 길, false = 돌아가야 함 */
export function isOnTheWay(viaM: number, pathM: number, maxExtraM: number = STATION_DETOUR.maxExtraM): boolean {
  return viaM - pathM <= maxExtraM;
}
