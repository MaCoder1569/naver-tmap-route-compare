/** 공통 데이터 모델 (DESIGN.md 3.1). 공급사 원본 형태는 이 밖으로 내보내지 않는다. */
import type { RouteOptionId } from "@/lib/route/routeOptions";

export type Provider = "naver" | "tmap";

/** WGS84 [lng, lat] */
export type LngLat = [number, number];

/** 구간 혼잡도. 정보 없는 구간은 traffic 에 넣지 않는다 */
export type CongestionLevel = "smooth" | "slow" | "jam";

/** path[from]~path[to] 구간의 혼잡도 (from < to, 둘 다 path 인덱스) */
export interface TrafficSpan {
  from: number;
  to: number;
  level: CongestionLevel;
}

/** path[from]~path[to] 구간 (from < to, 둘 다 path 인덱스) */
export interface PathSpan {
  from: number;
  to: number;
}

export interface RouteResult {
  provider: Provider;
  /** 경로 옵션 id (lib/route/routeOptions.ts) */
  option: RouteOptionId;
  /** 초 */
  durationSec: number;
  /** 미터 */
  distanceM: number;
  /** 원 */
  tollFare: number;
  fuelPrice?: number;
  taxiFare?: number;
  path: LngLat[];
  /** 구간별 혼잡도 (응답에 있을 때만) */
  traffic?: TrafficSpan[];
  /** 고속도로 구간 (주유소를 같은 방향 휴게소로만 거를 때 사용) */
  highways?: PathSpan[];
}

/** 장소 검색 결과 (DESIGN 3.4 /api/places) */
export interface Place {
  id: string;
  name: string;
  address: string;
  lng: number;
  lat: number;
}

export type FuelType = "gasoline" | "diesel" | "lpg" | "premium";

export interface GasStation {
  id: string;
  name: string;
  brand: string;
  lat: number;
  lng: number;
  prices: Partial<Record<FuelType, number>>;
  updatedAt?: string;
  /** 경로까지 수직거리 (m) */
  distFromRouteM: number;
  /** 출발지 기준 경로상 위치 (m) */
  distAlongRouteM: number;
}

export interface RouteStations {
  provider: Provider;
  stations: GasStation[];
}
