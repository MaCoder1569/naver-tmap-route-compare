# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 기준 문서
- **모든 작업은 `DESIGN.md`를 기준으로 한다.** 작업 시작 전에 관련 장을 읽고, 설계와 다르게 구현해야 하면 먼저 사용자에게 알린 뒤 `DESIGN.md`도 함께 고친다.
- `DESIGN.md` 8장 체크리스트 항목(API 엔드포인트, TMAP `searchOption` 값, 오피넷 파라미터·호출 한도, 약관, TMAP URL Scheme)은 **아직 검증되지 않은 가정**이다. 이 값에 의존하는 코드는 한 곳(설정/상수)에 모으고, 확인된 내용은 `DESIGN.md`에 반영한다. 확인되지 않은 API 응답을 지어내서 구현하지 않는다.
- 진행 상황은 `README.md`의 "진행 상황" 체크리스트를 갱신한다.

## 프로젝트 개요
네이버지도(NCP Maps Directions 5)와 TMAP(자동차 경로안내)의 자동차 경로를 한 지도에 겹쳐 비교하고, 경로 옵션(추천·시간·무료·큰길 등)을 전환하며, 경로 주변 주유소 유가(오피넷)를 보여주는 모바일 우선 웹앱. Next.js 초기 세팅(M0)까지 되어 있고, 구현 마일스톤은 `TODO.md`에 있다.

## 기술 스택 (예정)
- Next.js (App Router) + TypeScript, Tailwind CSS
- 지도: 네이버 Dynamic Map(Web) JS SDK — `MapAdapter`로 감싸서 사용
- `proj4`(오피넷 KATEC ↔ WGS84 변환), `@turf/turf`(경로 샘플링, 경로까지 거리 계산)
- 배포: Vercel

## 명령어
테스트 러너는 **Vitest**로 확정했다. 표준 Next.js 스크립트와 함께 아래 명령을 쓴다.
```bash
npm install
npm run dev     # 개발 서버
npm run build   # 프로덕션 빌드
npm run lint
npm run typecheck                       # tsc --noEmit
npm test                                # 전체 테스트
npx vitest run tests/shared/geo.test.ts        # 파일 하나만 실행
npx vitest run -t "이름"                # 테스트 이름으로 선택
```
- 우선 테스트할 대상: `lib/server/normalize.ts`(공급사 응답 → 공통 모델), `lib/shared/geo.ts`(KATEC 변환, 샘플링, 경로까지 거리), `lib/route/routeOptions.ts`(매핑). 공급사 응답 픽스처는 실제 curl 결과로만 만든다.
- 완료 검증(DESIGN.md 9장): 서울역→강남역으로 `/api/routes` 두 결과 확인 → `/api/stations`가 경로 500m 내 주유소만 반환하는지 지도에서 확인.

## 환경 변수
`.env.local`에 둔다(`.env*`는 gitignore, 키 이름만 `.env.example`에 기록).
`NAVER_MAPS_KEY_ID`, `NAVER_MAPS_KEY`, `TMAP_APP_KEY`, `OPINET_KEY`, `ITS_API_KEY`(국가교통정보센터 CCTV) + 지도 JS용 네이버 클라이언트 ID(도메인 제한, 공개 가능).

## 디렉터리 구조 (DESIGN.md 5장)
```
app/
  page.tsx, layout.tsx
  api/{places,reverse,routes,stations,stations/nearby,prices,cctv}/route.ts
lib/
  shared/    # 화면·서버 공통: types(공통 모델), config(검증 전 상수), brand, geo(KATEC 변환·샘플링·거리)
  server/    # 서버 전용: env(키), cache, rateLimit, normalize(공급사 응답 → 공통 모델)
    providers/   # 외부 API 클라이언트: naver, tmap, tmapPois, tmapReverse, opinet, its, http, fixtures
  route/     # 경로: routeOptions(옵션 매핑, 유일한 출처), routeRequest, routeService, routeFormat, deeplink, useRouteCompare
  station/   # 주유소: stationService, stationRequest, stationView, stationName, nearbyService, useStations, useNearbyStations
  place/     # 장소: placeService, reverseService, reverseGeocodeClient, location, usePlaceSearch, savedPlaces, useSavedPlaces
  price/     # 전국 평균 유가: avgPriceService, nationalAvg, useNationalAvg
  cctv/      # 경로 CCTV: cctvService, cctvRequest, cctvView, useCctvs
components/
  RouteCompareApp.tsx   # 화면 전체를 묶는 최상위 컴포넌트
  common/    # BrandTitle, SectionBoundary, ShowMoreButton
  route/     # RouteForm, SavedPlaces, CompareBar, RouteCard, OptionButtons, AppLinks
  station/   # StationLayer, StationPopup, StationSheet, StationViewToggle, FuelToggle, NearbyLayer, NearbySheet
  price/     # NationalAvgBar
  cctv/      # CctvToggle(지도 오른쪽 위), CctvLayer, CctvSheet, CctvPlayer
  map/       # MapView, MapAdapter(지도 SDK 추상화), NaverMapAdapter, SvgMapAdapter, MapErrorBoundary
tests/       # lib·components 와 같은 이름의 폴더로 나눔 (shared, server, route, station, place, price, cctv, map, app), helpers/
```

규칙: 기능(경로·주유소·장소·유가)별로 폴더를 나누고, 여러 기능이 같이 쓰는 것은 `shared/`, API 키를 쓰거나 서버에서만 도는 것은 `server/`에 둔다. 각 기능 폴더 안에서 `*Service`·`*Request`는 Route Handler에서 쓰는 서버 쪽, `use*`·`*Client`·`*View`·`*Format`은 화면 쪽이다.
공통 타입(`Provider`, `RouteResult`, `GasStation`, `RouteStations`)은 DESIGN.md 3.1의 정의를 그대로 따른다.

## 아키텍처 (DESIGN.md 3장 요약)
```
브라우저 ──▶ Next.js Route Handlers ──▶ 외부 API
            /api/places   → TMAP POI 검색
            /api/reverse  → TMAP 리버스 지오코딩 (현재 위치 → 장소 이름)
            /api/routes   → 네이버 Directions 5 + TMAP 경로 (병렬)
            /api/stations → 오피넷 반경 주유소 (경로 샘플링)
            /api/cctv     → 국가교통정보센터 CCTV (고속도로·국도, 경로 100m 안, DESIGN 3.7)
```
- `lib/server/providers/{naver,tmap,opinet}.ts`: 외부 API 클라이언트. 각 공급사 응답은 바로 `lib/server/normalize.ts`에서 공통 모델(`RouteResult`, `GasStation`)로 변환한다. UI·API 응답에는 공급사 원본 형태를 노출하지 않는다.
- `lib/route/routeOptions.ts`: 옵션 버튼 ↔ 네이버 `option` / TMAP `searchOption` 매핑의 **유일한 출처**. 지도 아래 버튼 줄("같이 비교", "네이버", "TMAP")은 이 설정에서 자동 생성한다.
- `lib/shared/geo.ts`: 좌표 변환·경로 샘플링·거리 계산.
- `/api/stations` 알고리즘(3.3): 화면의 경로(1~2개)를 함께 덮는 조회 중심점(`coverCenters`, 500m 간격 샘플, 덮는 반경 4.25km, 1회 최대 40곳) → 중심점마다 오피넷 `aroundAll.do` 반경 5km(동시성 5) → 주유소 ID로 중복 제거 → 경로까지 500m 초과·진행 방향 왼쪽·고속도로 구간의 휴게소 아닌 곳 제외 → `distAlongRouteM` 순 정렬. 하루 280회 예산(호출 전에 예약). 이 수치들은 `STATION_SEARCH` 상수 한 곳에 둔다.
- 경로 결과를 먼저 보여주고 주유소는 이어서 비동기로 불러온다.
- `lib/route/deeplink.ts`: 네이버 `nmap://route/car`(공식), TMAP `tmap://route`(비공식, 실기기 검증 전).
- `components/map/MapAdapter.ts`: 지도 SDK 추상화(`drawRoute`, `addMarker`, `fitBounds`, `panTo`, `openPopup`). 컴포넌트는 SDK를 직접 호출하지 않는다(약관 문제 시 지도 엔진 교체 대비).

## 코딩 규칙
- **API 키는 서버에서만 사용한다.** 외부 API 호출은 Route Handler/`lib/server/providers`에서만 하고, 클라이언트 컴포넌트에서 직접 호출하지 않는다.
- 좌표는 내부적으로 항상 **WGS84 `[lng, lat]`** 순서. 오피넷 KATEC 변환은 `lib/shared/geo.ts`에서만 한다. 시간 단위는 초(네이버 ms → s 변환), 거리는 m, 요금은 원.
- 두 공급사 호출은 `Promise.allSettled` + 타임아웃(5초)으로 처리해 한쪽이 실패해도 다른 쪽 결과를 반환한다(`errors` 배열에 실패 공급사 기록).
- 비용 제어: 서버 캐시 경로 60초, 오피넷 10분(브라우저는 지금 검색 결과만 메모리에 두고 재사용), IP 기준 레이트리밋(분당 비교 10회). 옵션 경로는 버튼 클릭 시에만 호출(lazy). 네이버는 첫 요청에 같이 비교 3개(`traoptimal:traavoidtoll:trafast`)를 묶어 호출(편한길은 누를 때).
- 색상 규칙: 네이버 = 초록, TMAP = 파랑(경로·카드·주유소 마커 공통).
- UI 문구는 한국어. 앱 이름은 "NaviDuo"(`lib/shared/brand.ts` 한 곳). "API 기준 경로" 안내 문구는 2026-11-26 사용자 요청으로 화면에서 뺐다.
