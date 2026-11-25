/**
 * 외부 API 관련 상수를 모아두는 곳.
 *
 * ⚠️ `verified: false` 인 값은 DESIGN.md 8장 체크리스트의 **검증 전 가정**이다.
 * M1(API 동작 확인)에서 실제 호출로 확인한 뒤 값을 고치고 `verified: true` 로 바꾸며,
 * 확인 결과는 DESIGN.md 에도 반영한다. 다른 파일에 이 값들을 다시 적지 않는다.
 */

export interface Endpoint {
  url: string;
  /** 공식 문서 또는 실제 호출로 확인했는지 */
  verified: boolean;
}

export const ENDPOINTS = {
  /** 네이버 NCP Maps Directions 5 (자동차) — 2026-11-25 실제 호출로 확인 (scripts/check-naver.sh) */
  naverDirections: {
    url: "https://maps.apigw.ntruss.com/map-direction/v1/driving",
    verified: true,
  },
  /** TMAP 자동차 경로안내 (POST) */
  tmapRoutes: {
    url: "https://apis.openapi.sk.com/tmap/routes?version=1",
    verified: true, // 2026-11-25 scripts/check-tmap.sh
  },
  /** TMAP POI 통합 검색 */
  tmapPois: {
    url: "https://apis.openapi.sk.com/tmap/pois?version=1",
    verified: true, // 2026-11-25 scripts/check-tmap.sh
  },
  /** 오피넷 반경 내 주유소 — 2026-11-25 실제 호출로 확인 (scripts/check-opinet.sh) */
  opinetAround: {
    url: "https://www.opinet.co.kr/api/aroundAll.do",
    verified: true,
  },
  /** 오피넷 주유소 상세 */
  opinetDetail: {
    url: "https://www.opinet.co.kr/api/detailById.do",
    verified: false,
  },
} as const satisfies Record<string, Endpoint>;

/** 공급사 호출 타임아웃 (DESIGN 3.4) */
export const PROVIDER_TIMEOUT_MS = 5_000;

/** 캐시 TTL (CLAUDE.md 비용 제어) */
export const CACHE_TTL_MS = {
  routes: 60 * 1_000,
  stations: 10 * 60 * 1_000,
} as const;

/** IP 기준 레이트리밋: 분당 비교 횟수 (DESIGN 3.4) */
export const RATE_LIMIT = {
  windowMs: 60 * 1_000,
  maxRequests: 10,
} as const;

/** 장소 검색 (DESIGN 3.4) */
export const PLACE_SEARCH = {
  minQueryLength: 2,
  debounceMs: 300,
  /** 한 번에 받을 결과 수 */
  count: 8,
  /** 검색어 최대 길이 */
  maxQueryLength: 50,
} as const;

/**
 * 경로 주변 주유소 탐색 (DESIGN 3.3).
 * 오피넷 반경 최대값·일일 호출 한도는 미확인 → M1/M7에서 조정.
 */
export const STATION_SEARCH = {
  sampleIntervalM: 3_000,
  maxSamplePoints: 40,
  searchRadiusM: 2_000,
  maxDistFromRouteM: 500,
  concurrency: 5,
  /** 오피넷 일일 호출 한도 (사용자 확인, 2026-11-25). 비교 1회 최대 호출 수를 이 안에서 설계해야 함 → M7 */
  opinetDailyLimit: 300,
  /** 캐시 키용 좌표 반올림 자릿수 */
  cacheCoordDecimals: 3,
  verified: false,
} as const;

/**
 * 네이버 Dynamic Map JS SDK. 신규 NCP Maps 상품은 `ncpKeyId` 파라미터를 쓴다(가정, 실기기·배포에서 확인).
 * 웹 서비스 URL(도메인)을 NCP 콘솔 Maps 앱에 등록해야 인증된다.
 */
export const NAVER_MAP_SDK = {
  url: "https://oapi.map.naver.com/openapi/v3/maps.js",
  keyParam: "ncpKeyId",
  loadTimeoutMs: 8_000,
  verified: false,
} as const;

/** 지도 경로 선 스타일. 겹치는 구간은 네이버를 굵게 아래에, TMAP 을 가늘게 위에 그려 둘 다 보이게 한다. */
export const ROUTE_LINE = {
  naver: { width: 9, zIndex: 10 },
  tmap: { width: 4, zIndex: 20 },
  /** 강조된 경로는 굵기 +2, 나머지는 흐리게 */
  highlightExtraWidth: 2,
  dimOpacity: 0.3,
  opacity: 0.9,
} as const;

/** 경로 색상 (네이버 = 초록, TMAP = 파랑) */
export const PROVIDER_COLORS = {
  naver: "#03c75a",
  tmap: "#2563eb",
} as const;

/**
 * 오피넷 좌표계(KATEC) proj4 정의.
 * 국내에서 널리 쓰이는 KATEC(TM128, Bessel + towgs84 7파라미터) 정의를 가정했다.
 * 2026-11-25: 이 정의로 변환한 좌표로 오피넷을 호출했을 때, 응답 DISTANCE와
 * 우리가 계산한 KATEC 평면거리가 1m 이내로 일치 (fixtures/opinet). 절대 위치(towgs84)는
 * M7/M8에서 지도 위 실제 주유소 위치와 대조해 최종 확인한다.
 */
export const KATEC_PROJ = {
  def:
    "+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +units=m +no_defs " +
    "+towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43",
  verified: false,
} as const;
