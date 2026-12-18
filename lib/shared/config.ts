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
  /**
   * TMAP 리버스 지오코딩 (좌표 → 주소·건물명). 출발지 "현재 위치"를 이름으로 보여주는 데 쓴다 (2026-11-26).
   * 공식 문서 기준, 실제 응답은 키가 있는 곳에서 scripts/check-tmap.sh 로 확인 전.
   */
  tmapReverseGeocode: {
    url: "https://apis.openapi.sk.com/tmap/geo/reversegeocoding?version=1",
    verified: false,
  },
  /** 오피넷 반경 내 주유소 — 2026-11-25 실제 호출로 확인 (scripts/check-opinet.sh) */
  opinetAround: {
    url: "https://www.opinet.co.kr/api/aroundAll.do",
    verified: true,
  },
  /** 오피넷 전국 주유소 평균가격(현재) — 2026-11-26 실제 호출로 확인 (fixtures/opinet/avgAllPrice.json) */
  opinetAvgAll: {
    url: "https://www.opinet.co.kr/api/avgAllPrice.do",
    verified: true,
  },
  /**
   * 국가교통정보센터(ITS) CCTV 정보 (2026-12-08, 경로 CCTV 보기). 공공데이터 공개 문서 기준이며
   * 2026-12-09 배포 점검 주소로 실제 응답 확인(파라미터 그대로 JSON). 파라미터·응답 필드는 CCTV_SEARCH 에 모아 둔다.
   */
  itsCctv: {
    url: "https://openapi.its.go.kr:9443/cctvInfo",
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
  /** 전국 평균가: 모든 사용자에게 같은 값이라 1시간 (2026-11-26) */
  avgPrice: 60 * 60 * 1_000,
} as const;

/** IP 기준 레이트리밋: 분당 비교 횟수 (DESIGN 3.4) */
export const RATE_LIMIT = {
  windowMs: 60 * 1_000,
  maxRequests: 10,
} as const;

/**
 * 경유지 (2026-11-26 사용자: 네이버지도 앱처럼 + 로 계속 추가, − 로 빼기, 순서 바꾸기).
 * 두 API 공통 한도에 맞춰 최대 5개.
 * - 네이버 Directions 5: `waypoints=lng,lat|lng,lat` 최대 5개 (공식 문서). 15개는 Directions 15(다른 상품·주소)라 쓰지 않는다.
 * - TMAP 자동차 경로안내: `passList=x,y_x,y` 최대 5개 (공식 문서 기준). 응답 pointType B1~ 가 경유지.
 * 2026-11-26 실응답 확인(헬리오시티→원주역→단양역→안동역, fixtures 의 helio-wonju-danyang-andong 파일):
 * - 네이버: path 한 줄, summary.waypoints[{location, distance, duration, pointIndex}], guide type 87 = 경유지
 * - TMAP: pointType B1·B2 = 경유지. 도착(E) 뒤에 index 없는 "경유지와 연결된 가상의 라인"(경유지 좌표 → 도로 위 점)이
 *   LineString 으로 붙어 와서 정규화에서 뺀다(안 빼면 도착지에서 경유지로 직선이 그려졌다)
 */
export const WAYPOINTS = {
  max: 5,
  naverSeparator: "|",
  tmapSeparator: "_",
  verified: true,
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

/** 현재 위치 → 장소 이름 (리버스 지오코딩) */
export const REVERSE_GEOCODE = {
  /** TMAP addressType: A10 = 행정동·법정동·도로명 주소를 모두 (공식 문서 기준, 미확인) */
  addressType: "A10",
  /** 같은 자리(약 10m)는 캐시에서 */
  cacheDecimals: 4,
  cacheTtlMs: 10 * 60 * 1_000,
  /** IP 당 분당 호출 수 (현재 위치 버튼을 누를 때만 부른다) */
  maxPerMinute: 10,
} as const;

/**
 * 경로 주변 주유소 탐색 (DESIGN 3.3, M7 재설계).
 * 오피넷 하루 300회 한도 때문에 반경을 최대(5km)로 키우고, 두 경로가 같은 조회 중심점을 함께 쓴다.
 * 중심점 간격은 "경로에서 500m 안의 주유소를 놓치지 않는" 최대값(반경 - 500m 안을 덮도록)으로 잡는다.
 */
export const STATION_SEARCH = {
  /** 오피넷 aroundAll 반경. 10km 를 요청해도 5km 안만 돌려줌 (2026-11-25 실측, 최대 4,974m) */
  searchRadiusM: 5_000,
  /** 조회·고속도로 휴게소 판정 거리 (휴게소는 본선에서 떨어져 있을 수 있다) */
  maxDistFromRouteM: 500,
  /**
   * 일반도로 구간에서 "가는 길"로 보는 거리. 500m 면 옆 동네 길의 주유소도 들어와 실제로는 길을 벗어나야 했다
   * (2026-11-27 사용자: 여의도 출발, 대방역 옆 네오시티 주유소 약 300m). 실응답에서 길가 주유소는 15~54m,
   * 벗어나야 하는 곳은 297~453m 였다 (헬리오시티→안동역). 사용자 "무조건 가는 경로에 있는 거만" → 길가만 남도록 60m.
   * 추가 호출 없이 좌표로만 본다 (주유소마다 경유 경로를 묻는 방식은 느리고 호출이 많아 뺐다, 2026-11-27 사용자 선택).
   * 고가도로 바로 아래 주유소처럼 60m 안이지만 그 길에서 못 들어가는 곳은 못 거른다.
   */
  localMaxDistFromRouteM: 60,
  /** 경로 바로 위로 보는 거리: 이 안이면 진행 방향 왼쪽이어도 남긴다 (좌표 오차) */
  sideToleranceM: 15,
  /**
   * 경로가 한 주유소 옆을 두 번 지날 때(경유지에 들렀다 같은 길로 되돌아오는 등) 가장 가까운 선분보다
   * 이만큼 더 멀어도 같은 길의 다른 지나감으로 본다 (왕복 차로 폭 정도)
   */
  otherPassToleranceM: 50,
  /** 경로를 따라 덮였는지 검사하는 간격 */
  coverStepM: 500,
  /** 주유소 보기 1회에 부르는 최대 중심점 수 (두 경로 합계). 넘으면 고르게 골라 일부 구간만 조회 */
  maxCenters: 40,
  /** 오피넷 동시 호출 수. 호출 횟수(하루 한도)는 그대로고 기다리는 시간만 준다 (2026-11-27 5→10) */
  concurrency: 10,
  /** 오피넷 일일 한도 (사용자 확인, 2026-11-25) */
  opinetDailyLimit: 300,
  /** 서버가 스스로 멈추는 하루 호출 수 (한도보다 조금 낮게, 수동 확인용 여유) */
  opinetDailyBudget: 280,
  /** 캐시 키용 좌표 반올림 자릿수 */
  cacheCoordDecimals: 3,
  /** 레거시 샘플링(samplePath) 기본값 */
  sampleIntervalM: 3_000,
  maxSamplePoints: 40,
  verified: true,
} as const;

/** 오피넷 유종 코드 (prodcd) */
export const OPINET_FUEL_CODES = {
  gasoline: "B027",
  diesel: "D047",
  lpg: "K015",
  premium: "B034",
} as const;

/**
 * 주유소 보기 "주변": 현재 위치(못 찾으면 출발지) 반경 안에서 가격이 낮은 순 몇 곳 (2026-11-26 사용자 요청).
 * 오피넷 aroundAll 1회로 끝난다 (반경은 오피넷 최대 5km).
 */
export const STATION_NEARBY = {
  radiusM: STATION_SEARCH.searchRadiusM,
  limit: 10,
} as const;

/** 주유소 보기 "최저가": 경로별 가격이 낮은 순 몇 곳 (2026-11-26 사용자 요청, 탭 이름에서 TOP5는 11-27에 뺌) */
export const STATION_MAP = {
  topPerRoute: 5,
} as const;

/** 지도 말풍선의 상표 배지 (로고 대신 짧은 글자 + 색) */
export const BRAND_BADGE: Record<string, { text: string; color: string }> = {
  "SK에너지": { text: "SK", color: "#e2231a" },
  "GS칼텍스": { text: "GS", color: "#00a651" },
  "HD현대오일뱅크": { text: "HD", color: "#0060ae" },
  "S-OIL": { text: "S", color: "#f6a800" },
  "자영알뜰": { text: "알", color: "#6b7280" },
  "고속도로알뜰": { text: "알", color: "#6b7280" },
  "농협알뜰": { text: "농", color: "#2e7d32" },
  "자가상표": { text: "자", color: "#9ca3af" },
  E1: { text: "E1", color: "#d81b60" },
  "SK가스": { text: "SK", color: "#e2231a" },
};

/** 오피넷 상표 코드 (POLL_DIV_CD) → 표시 이름 */
export const OPINET_BRANDS: Record<string, string> = {
  SKE: "SK에너지",
  GSC: "GS칼텍스",
  HDO: "HD현대오일뱅크",
  SOL: "S-OIL",
  RTE: "자영알뜰",
  RTX: "고속도로알뜰",
  NHO: "농협알뜰",
  ETC: "자가상표",
  E1G: "E1",
  SKG: "SK가스",
};

/**
 * 네이버 Dynamic Map JS SDK. 신규 NCP Maps 상품은 `ncpKeyId` 파라미터를 쓴다(가정, 실기기·배포에서 확인).
 * 웹 서비스 URL(도메인)을 NCP 콘솔 Maps 앱에 등록해야 인증된다.
 */
export const NAVER_MAP_SDK = {
  url: "https://oapi.map.naver.com/openapi/v3/maps.js",
  keyParam: "ncpKeyId",
  /**
   * GL(벡터) 지도: 두 손가락 확대·축소가 정수 단계로 끊기지 않고 소수 줌으로 부드럽게 바뀐다
   * (2026-11-28 사용자 요청, 네이버 문서 tutorial-1-GL: `submodules=gl` + 지도 옵션 `gl: true`).
   * 하드웨어 가속이 꺼진 기기는 SDK가 알아서 래스터 타일로 보여 준다. GL로 지도를 못 만들면 래스터로 다시 만든다.
   * 문제가 생기면 false 로 끄면 예전(정수 줌 래스터) 지도로 돌아간다. 실기기 확인 전(가정).
   */
  gl: true,
  loadTimeoutMs: 8_000,
  verified: false,
} as const;

/**
 * 네이버 지도 실시간 교통 레이어(`naver.maps.TrafficLayer`). 지도 오른쪽 위 버튼으로 켜고 끈다(2026-12-09 사용자).
 * 지도 전체 도로에 네이버지도 앱과 같은 실시간 교통 색을 칠한다(타일 방식, 우리 경로에만 한정할 수 없음).
 * 문서(naver.maps.TrafficLayer): interval 은 자동 새로고침 주기(ms, 최소 5분, 0이면 끔).
 * GL 지도(`NAVER_MAP_SDK.gl`)에서 되는지는 문서에 없다 → 실기기 확인 전(가정). 레이어를 못 만들면 버튼만 꺼지고 지도는 그대로.
 * 호출 한도·요금은 지도 타일에 포함된다고 가정(별도 API 아님).
 */
export const NAVER_TRAFFIC_LAYER = {
  intervalMs: 300_000,
  verified: false,
} as const;

/** 실시간 교통을 켰을 때 경로 선 방식 (ROUTE_LINE.withTrafficLayer) */
export type TrafficLineMode = "beside" | "translucent";

/**
 * 지도 경로 선 스타일. 두 경로를 함께 보일 때는 진행 방향 기준 네이버를 왼쪽, TMAP 을 오른쪽으로
 * offsetPx 만큼 옮겨 겹치는 구간도 나란히 보이게 한다(혼잡도 색이 어느 경로 것인지 구분되게).
 */
export const ROUTE_LINE = {
  naver: { width: 5, zIndex: 10, offsetPx: -3 },
  tmap: { width: 5, zIndex: 20, offsetPx: 3 },
  /** 강조된 경로는 굵기 +1, 나머지는 흐리게 */
  highlightExtraWidth: 1,
  dimOpacity: 0.3,
  opacity: 0.9,
  /**
   * 실시간 교통(TrafficLayer)을 켰을 때 경로 선 모양. 레이어가 경로 선 밑에 깔려 교통 색이 가려지는 문제(2026-12-09 사용자).
   * 두 방식 모두 쓴다(2026-12-09 사용자): 신호등을 켜면 기본(`mode`)은 옆으로, 버튼 아래 "반투명" 버튼으로 반투명 켜고 끄기.
   * - translucent: 굵기·색·간격 그대로 반투명 (PR #82)
   * - beside: 원래 색·굵기로 도로 바깥 옆으로 비켜 그림 (진행 방향 기준 네이버 왼쪽, TMAP 오른쪽, 경로가 하나여도)
   * 두 방식 모두 경로 위 혼잡도 덧칠과 "정확하지 않음" 안내는 뺀다.
   */
  withTrafficLayer: {
    mode: "beside" as TrafficLineMode,
    translucent: { opacity: 0.35, dimOpacity: 0.15 },
    beside: { width: 5, offsetPx: { naver: -8, tmap: 8 } },
  },
} as const;

/**
 * 앱 길안내 딥링크 (DESIGN 3.6). 네이버는 공식 URL Scheme, TMAP 은 공개 예시 기반이라 실기기 검증 전.
 * 안드로이드는 intent:// 로 열어 앱이 없으면 스토어로 가게 하고, iOS 는 일정 시간 뒤 스토어로 보낸다.
 */
export const DEEPLINK = {
  naver: {
    url: "nmap://route/car",
    scheme: "nmap",
    androidPackage: "com.nhn.android.nmap",
    iosStore: "https://apps.apple.com/kr/app/id311867728",
    verified: true,
    viaSupported: true,
    /** nmap://route/car 경유지 v1~v5 (공식 URL Scheme 문서 기준 최대 5개) */
    maxVias: 5,
  },
  tmap: {
    url: "tmap://route",
    scheme: "tmap",
    androidPackage: "com.skt.tmap.ku",
    iosStore: "https://apps.apple.com/kr/app/id431589174",
    /**
     * goalname/goalx/goaly(도착, x=경도·y=위도). 안드로이드는 예전 rGoName/rGoX/rGoY 를 무시하고 앱만 연다는 보고가 있어
     * goal* 로 바꿨다(공식 문서 없음, 커뮤니티 보고 기준). 출발 startname/startx/starty 는 확인 안 됨: 무시되면 현재 위치에서 출발.
     * 경유지 파라미터는 알려진 것이 없어, 주유소 들르기는 주유소를 목적지로 안내한다(viaSupported=false).
     */
    verified: false,
    viaSupported: false,
  },
  /** iOS 에서 앱이 안 열렸다고 보고 스토어로 보내기까지 */
  storeFallbackMs: 1_500,
} as const;

/**
 * 구간별 혼잡도 (추가 호출 없이 경로 응답에 들어 있는 값만 쓴다).
 * - 네이버 Directions 5: `route.<option>[0].section[]` 의 `pointIndex`·`pointCount`·`congestion`.
 *   서울역→강남역 픽스처에서 1·2 값 확인(2026-11-26). 0 = 정보 없음, 3 = 혼잡은 공식 문서 기준(실응답 미확인).
 *   section 은 주요 도로 몇 개만 들어 있어 나머지 구간은 정보 없음이다.
 * - TMAP: 요청에 `trafficInfo: "Y"` 를 넣으면 LineString feature 의 `geometry.traffic` 에
 *   `[시작 index, 끝 index, 혼잡도, 속도]` 가 온다(공식 문서 기준, 실응답 미확인 — verified: false).
 *   혼잡도 0 정보없음, 1 원활, 2 서행, 3 지체, 4 정체.
 */
/**
 * 고속도로 구간과 그 구간에서 들를 수 있는 주유소 (2026-11-26, 헬리오시티→안동역 실제 응답으로 확인).
 * - TMAP 경로 LineString 의 roadType: 0 = 고속국도(중앙·광주원주·중부 고속도로 등), 1 = 도시고속화도로
 * - 네이버는 구간 정보가 section(주요 도로 이름)뿐이라 이름으로 판단 (예: "중앙고속도로")
 * - 고속도로 위에서는 같은 방향 휴게소 주유소만 들를 수 있다. 오피넷 이름에 "치악(부산방향)주유소"처럼 방향이 붙고,
 *   한국도로공사 직영 알뜰은 상표 코드 RTX(고속도로알뜰)
 */
export const HIGHWAY = {
  tmapRoadTypes: [0, 1] as readonly number[],
  naverSectionName: /고속도로|고속화도로/,
  /** 네이버 guide 안내 문구. section 에 빠진 고속도로(예: 수도권제1순환)도 진입~출구로 잡는다 */
  naverGuideEnter: /고속도로 진입/,
  naverGuideExit: /고속도로 출구/,
  /**
   * 자동차전용도로(예: 성남이천로, 국도3호선 성남~장호원) 는 TMAP roadType 이 2(국도) 라 고속도로로 안 잡힌다.
   * 일반도로에서 "방향" 안내(turnType 117 오른쪽·118 왼쪽)로 올라탄 도로는, 이름이 바뀌거나
   * 교차로 회전(11~19) 안내가 나올 때까지 고속도로처럼 본다 (2026-11-27 사용자: 태전 부근 S-OIL 이 길 위로 보였지만
   * 실제로는 크게 돌아가야 했다). JC 는 고속도로에서 갈아타도 같다. turnType 뜻은 TMAP 문서 기준.
   */
  /**
   * 2026-11-27 사용자: 여의도→헬리오시티(경유)→안동역 TMAP 경로에서 태전 부근 광주제일 주유소(성남이천로 아래)가 또 떴다.
   * 그 경로는 대원IC 가 아니라 다른 이름의 지점(예: "여수교차로")에서 방향 안내로 올라탄 것으로 보여(실응답 미확인),
   * 이름 조건을 빼고 방향 안내(117·118) 자체를 진입로로 본다. "…앞"(IC 앞 교차로 등)은 일반 교차로라 뺀다.
   */
  tmapNotRampName: /앞$/,
  tmapJunctionName: /(JC|분기점)$/,
  tmapRampTurnTypes: [117, 118] as readonly number[],
  tmapIntersectionTurnTypes: [11, 12, 13, 14, 15, 16, 17, 18, 19] as readonly number[],
  /** IC 로 올라탄 도로 중 이 roadType 까지만 (0 고속국도 ~ 4 지방도). 시내 주요도로(5~)는 IC 이름이어도 일반도로로 본다 */
  tmapRampMaxRoadType: 4,
  /**
   * 한 경로에서 고속도로·자동차전용도로로 판정한 구간을 다른 경로가 같은 방향으로 지나면 그쪽도 같게 본다.
   * 네이버 응답에는 자동차전용도로 표시가 없어서 TMAP 판정을 빌린다 (선분 가운데가 이 거리 안이면 같은 길)
   */
  shareWithinM: 30,
  stationName: /휴게소|방향\)/,
  stationBrands: ["고속도로알뜰"] as readonly string[],
} as const;

export const TRAFFIC = {
  naverCongestion: { 1: "smooth", 2: "slow", 3: "jam" },
  tmapCongestion: { 1: "smooth", 2: "slow", 3: "jam", 4: "jam" },
  tmapRequestParam: { trafficInfo: "Y" },
  verified: { naver: true, tmap: true }, // TMAP: 2026-11-26 배포본에서 앱과 일치(사용자 확인)
  /**
   * 지도에 칠할지. 네이버는 큰 도로 몇 개에 도로 하나당 값 하나라 앱과 달라 보이지만(2026-11-26 사용자 확인)
   * 2026-11-27 사용자 요청으로 다시 칠하고, 대신 지도 왼쪽 위에 부정확할 수 있다는 안내를 띄운다.
   */
  display: { naver: true, tmap: true },
  /** 이 공급사 경로가 지도에 있으면 지도 왼쪽 위에 띄우는 안내 (없는 공급사는 안내 없음) */
  note: { naver: "네이버지도 혼잡도는 정확하지 않음" } as Partial<Record<"naver" | "tmap", string>>,
  /** 원활은 경로 원래 색 그대로 둔다(네이버 초록과 겹치지 않게). 서행·정체만 덧칠 */
  colors: { slow: "#f59e0b", jam: "#ef4444" },
  /** 덧칠 선은 경로 선보다 이만큼 가늘게 그려 테두리에 경로 색이 남게 한다 */
  insetPx: 1.5,
  minWidth: 2.5,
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
 * 2026-11-25 M7: 변환한 "GS칼텍스 서계주유소" 좌표(37.55236, 126.96893)가 TMAP POI 같은 주유소
 * 좌표(37.55234, 126.96897)와 약 4m 차이 → 절대 위치도 확인.
 */
export const KATEC_PROJ = {
  def:
    "+proj=tmerc +lat_0=38 +lon_0=128 +k=0.9999 +x_0=400000 +y_0=600000 +ellps=bessel +units=m +no_defs " +
    "+towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43",
  verified: true,
} as const;

/** 오피넷이 안 될 때 화면·서버 오류가 함께 쓰는 문구. 이 문구로 시작하는 주유소 오류면 주유소 보기를 숨긴다 (2026-11-26 사용자) */
export const OPINET_DOWN_MESSAGE = "오피넷 연결 실패";

/**
 * CCTV 기능 켜기/끄기 (2026-12-18 사용자: Vercel 서버가 ITS 에 연결하지 못해 화면에서 아예 뺌).
 * false 면 지도 버튼·카메라·영상 창이 안 보이고 /api/cctv 도 ITS 를 부르지 않는다. 코드는 남겨 두고 true 로 바꾸면 다시 켜진다.
 */
export const CCTV_FEATURE = {
  enabled: false,
} as const;

/**
 * 경로 CCTV 보기 (2026-12-08 사용자: 네이버지도 앱처럼 가는 길의 CCTV 를 지도에 띄우고 누르면 영상).
 * 국가교통정보센터(ITS) cctvInfo 는 고속도로(ex)·국도(its)만 준다. 시내 도로(UTIC)는 나중에.
 * 파라미터·응답 필드는 2026-12-09 배포에서 실제 응답으로 확인(verified). 하루 한도·영상 주소 유효 시간은 미확인.
 */
export const CCTV_SEARCH = {
  /** ITS type: ex = 고속도로, its = 국도 */
  roadTypes: ["ex", "its"] as const,
  /**
   * ITS cctvType: 1 실시간 스트리밍(HLS), 2 동영상 파일, 3 정지 영상, 4 HTTPS 실시간 스트리밍, 5 HTTPS 동영상.
   * 우리 사이트는 https 라 http 영상은 브라우저가 막는다(mixed content) → 4 를 쓴다.
   */
  cctvType: "4",
  /**
   * 경로를 감싸는 조회 상자 하나의 가로·세로 최대 길이(도, 판정 거리 여유 포함). 상자마다 ex·its 를 한 번씩 부른다.
   * 2026-12-09 배포 실측: 0.1° 상자 1.5초(판교, 60건), 1° 칸은 10초 넘게 응답 없음.
   * 넓이(0.012°²)로만 묶었을 때 동서로 곧은 길(영동고속도로)에서 가늘고 긴 상자가 시간 초과 → 변 길이로.
   */
  boxMaxSideDeg: 0.1,
  /** 긴 선분을 나누는 간격(도). 상자를 끊을 수 있는 최소 단위 */
  boxStepDeg: 0.01,
  /**
   * 안 막히는 구간은 경로 순서대로 이 칸 수마다 하나만 부른다 (2026-12-09 사용자: 막히는 곳은 촘촘히, 아닌 곳은 띄엄띄엄).
   * 서행·정체 구간이 지나는 칸은 모두 부른다.
   */
  sparseEvery: 3,
  /** 한 번에 부르는 최대 상자 수 (#70 과 같은 40. 넘으면 막히는 칸부터 두고 나머지를 고르게 → partial) */
  maxBoxes: 40,
  /** 경로에서 이 거리 안의 CCTV 만 "가는 길"로 본다 (반대편 차로·옆 도로 CCTV 도 들어올 수 있다) */
  maxDistFromRouteM: 100,
  /**
   * 동시에 보내는 ITS 요청 수. PR #70(0.1° 칸 최대 80건, 동시 6)은 잘 됐다. 차단은 1° 칸·가늘고 긴 상자처럼
   * ITS 가 10초 안에 못 끝내는 무거운 조회를 보낸 뒤부터 생겼다(추정) → 상자를 0.1° 로 되돌리고 동시 6 은 유지.
   */
  concurrency: 6,
  /** 한 건도 못 받은 채 연결 실패·시간 초과가 이만큼 나면 남은 상자는 부르지 않는다(차단 중에 더 두드리지 않게) */
  maxFailuresPerSearch: 2,
  /** 조회 전체가 연결 실패로 끝나면 이 시간 동안 ITS 를 부르지 않고 바로 실패를 돌려준다 (서버 인스턴스 메모리) */
  cooldownMs: 3 * 60 * 1_000,
  /**
   * 전체 시간 예산. 이 시간이 지나면 아직 시작하지 않은 상자는 부르지 않고 받은 것만 돌려준다(partial).
   * 시작한 호출은 timeoutMs 안에 끝나므로 응답은 늦어도 약 startDeadlineMs + timeoutMs 안에 온다.
   */
  startDeadlineMs: 18_000,
  /**
   * ITS 한 번 호출의 시간 제한. 다른 공급사(5초)보다 길게: 2026-12-09 배포에서 5초 안에 응답이 없어
   * 모두 실패했다(원인 확인 중). CCTV 는 버튼을 켰을 때만 부르고 경로 결과와 따로 돌아 기다려도 된다.
   */
  timeoutMs: 10_000,
  /** 영상 주소에 시간 제한 토큰이 붙을 수 있어 짧게 (가정) */
  cacheTtlMs: 5 * 60 * 1_000,
  verified: true,
} as const;
