# TODO — 구현 마일스톤

`DESIGN.md`를 기준으로 구현 순서를 나눈 체크리스트입니다.
각 마일스톤은 **끝났을 때 그 자체로 실행하고 테스트할 수 있는 상태**가 되도록 잘랐습니다.

## 진행 원칙
- 마일스톤 하나 = 브랜치/PR 하나. "완료 기준"을 모두 통과하면 체크하고 `README.md` 진행 상황도 갱신한다.
- `DESIGN.md` 8장 항목은 **검증 전 가정**이다. 관련 값(엔드포인트, `searchOption`, 오피넷 파라미터, URL Scheme)은
  `lib/shared/config.ts`·`lib/route/routeOptions.ts`에만 두고, 확인되면 `DESIGN.md`에 반영한다.
- 테스트용 응답 픽스처는 **실제 API 호출로 받은 응답만** 쓴다(키·개인정보 제거). 응답 형태를 지어내지 않는다.
- 키가 없어도 UI를 돌려볼 수 있도록 `USE_FIXTURES=1`이면 서버가 외부 API 대신 저장된 픽스처를 반환한다(M3에서 도입).

---

## M0. 프로젝트 초기 세팅 ✅
> 목표: 빈 앱이 뜨고, 린트·테스트·빌드가 돈다. (키 불필요)

- [x] Next.js(App Router) + TypeScript + Tailwind 초기화
- [x] 테스트 러너 Vitest 설정 (`tests/`, 컴포넌트 테스트는 jsdom)
- [x] `proj4`, `@turf/turf` 설치 (스모크 테스트 포함)
- [x] `.env.example`에 키 이름 기록 (`NAVER_MAPS_KEY_ID`, `NAVER_MAPS_KEY`, `TMAP_APP_KEY`, `OPINET_KEY`, `NEXT_PUBLIC_NAVER_MAP_CLIENT_ID`, `USE_FIXTURES`)
- [x] `lib/shared/config.ts`: 엔드포인트·타임아웃·캐시 TTL 등 검증 전 상수를 한 곳에 (`verified: false` 표시)
- [x] `lib/server/env.ts`: 서버 키 읽기, 누락 키 안내, 픽스처 모드 판별
- [x] GitHub Actions: `lint` + `typecheck` + `test` + `build`

**완료 기준**
- [x] `npm run dev` → 홈 페이지 표시
- [x] `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` 모두 통과 (CI는 푸시 후 확인)

**명령어**: `npm test` (전체), `npx vitest run tests/server/env.test.ts` (파일 하나), `npx vitest run -t "키워드"` (테스트 이름으로)

---

## M1. API 키 발급 · 동작 확인 · 픽스처 수집
> 목표: DESIGN.md 8장 가정을 실제 호출로 확인하고, 이후 테스트에 쓸 실제 응답을 저장한다.

- [x] 키 발급: NCP Maps(신규 Maps 상품) — Dynamic Map, Directions 5
- [x] 키 발급: 오피넷 키
- [x] 키 발급: TMAP 앱키 (앱 생성 + TMAP 상품 사용 신청 필요)
- [x] `scripts/check-*.sh`: 서울역→강남역으로 각 API 호출하는 curl 스크립트 (키는 `.env.local`에서 읽고, 응답에 키 값이 있으면 저장 거부)
  - [x] 네이버 Directions 5 (`traoptimal:trafast:traavoidtoll` 묶음 호출 + `tracomfort:traavoidcaronly`)
  - [x] TMAP 자동차 경로 (`searchOption` 0·1·2·3·4·10 각각), TMAP POI 검색
  - [x] 오피넷 `aroundAll.do` (좌표계: 응답 거리와 KATEC 계산 거리 1m 이내 일치)
  - [ ] 오피넷 반경 최대값, `detailById.do`
- [ ] 응답을 `fixtures/{naver,tmap,opinet}/*.json`으로 저장 (키·불필요 필드 제거)
- [ ] 확인 결과를 `DESIGN.md` 3.5 옵션 매핑과 8장 체크리스트에 반영 (무료량·호출 한도 포함)
- [x] `tracomfort` ↔ TMAP `3`을 "큰길"로 묶어도 되는지 → 묶지 않음. 2026-11-26 앱 기준 재정리로 TMAP `3`은 빠지고 `tracomfort`는 네이버 "큰길"
- [x] 각 서비스 무료 이용량·호출 한도: 오피넷 하루 300회, 네이버·TMAP은 여유 (사용자 확인)

**완료 기준**
- 스크립트 3개가 키만 넣으면 200 응답을 출력
- 픽스처 파일이 커밋되어 있고, DESIGN.md 8장 해당 항목이 체크/수정됨

---

## M2. 공통 모델 · 지리 유틸 (순수 함수) ✅
> 목표: 외부 호출 없이 단위 테스트로 검증되는 핵심 로직. (키 불필요, M1과 병행 가능)

- [x] `lib/shared/types.ts`: `Provider`, `RouteResult`, `GasStation`, `RouteStations` (DESIGN 3.1)
- [x] `lib/shared/geo.ts`
  - [x] KATEC ↔ WGS84 변환 (proj4, 정의는 `lib/shared/config.ts`의 `KATEC_PROJ` — M1에서 실제 좌표로 검증)
  - [x] 경로 샘플링 `samplePath`: 약 3km 간격, 최대 40점 (turf `along`)
  - [x] 경로까지 수직거리·경로상 위치 `positionOnRoute` (`pointToLineDistance`, `nearestPointOnLine`)
  - [x] 겹치는 구간 오프셋용 `offsetPath` (turf `lineOffset`, 이후 화면 픽셀 기준 `components/map/MapAdapter.ts` `offsetPolyline`으로 바뀌어 삭제), 캐시 키용 `roundCoord`
- [x] `lib/server/cache.ts`(TTL 메모리 캐시, 동시 요청 공유), `lib/server/rateLimit.ts`(IP 기준 분당 N회)

**완료 기준**
- [x] `npm test`: 알려진 좌표 KATEC↔WGS84 왕복 오차 < 1m, 샘플 개수·간격, 거리 계산, 캐시 만료, 레이트리밋 초과 시 거절

---

## M3. 경로 API 서버 (`/api/routes`) — F2 ✅
> 목표: 서버만으로 두 회사 경로를 공통 모델로 받아볼 수 있다. (M1 픽스처, M2 필요)

- [x] `lib/route/routeOptions.ts`: 버튼 ↔ 네이버 `option` / TMAP `searchOption` 매핑의 유일한 출처
- [x] `lib/server/providers/{naver,tmap}.ts` (키는 서버 env에서만), `http.ts`(에러에 키·헤더 미포함)
- [x] `lib/server/normalize.ts`: 각 응답 → `RouteResult` (ms→s, `[lng,lat]`, m, 원, TMAP 구간 중복 좌표 제거)
- [x] `lib/route/routeService.ts` / `lib/route/routeRequest.ts`
  - [x] `Promise.allSettled` + 타임아웃 5s, 한쪽 실패 시 `errors`에 기록
  - [x] 60초 캐시(실패는 캐시 안 함), IP 레이트리밋 분당 10회
  - [x] 첫 요청은 네이버 3옵션 묶음 호출, 이후 옵션은 요청한 것만 (4개 이상이면 3개씩 나눠 호출)
  - [x] 좌표·옵션 검증(국내 범위 밖이면 400)
- [x] `POST /api/routes` `{origin, destination, options?}` → `{results, errors}`
- [x] `USE_FIXTURES=1` 모드: 외부 호출 대신 `fixtures/` 응답 사용

**완료 기준**
- [x] 단위 테스트: 픽스처 → `RouteResult` 변환값 검증, 한쪽 provider가 throw/타임아웃이어도 다른 쪽 결과 반환
- [x] `curl -X POST localhost:3000/api/routes`(서울역→강남역)로 두 결과 확인 (실키 / 픽스처 모드 각각), 레이트리밋 11번째 429 확인

**참고**: 이 클라우드 세션에서 서버를 띄워 실제 API를 부르려면 `NODE_USE_ENV_PROXY=1`이 필요하다(로컬·Vercel에서는 불필요).

---

## M4. 장소 검색 (`/api/places`) + 입력 UI — F1 ✅
> 목표: 출발/도착을 검색해 좌표를 고를 수 있다. (경로 기능과 독립)

- [x] `GET /api/places?q=` → `{places: [{id, name, address, lng, lat}]}` (TMAP POI, 2글자 이상, 결과 없음 204 → 빈 배열, 60초 캐시, IP당 분당 60회)
- [x] 입력 화면(`components/route/RouteForm.tsx`): 300ms 디바운스 자동완성, 현재 위치, 출발/도착 스왑 (승인된 시안대로)
- [x] 선택된 출발/도착 상태를 페이지에 표시 (지도 전 단계, "출발 → 도착" + M5 자리. 위도·경도는 화면에 보이지 않음)

**완료 기준**
- 단위 테스트: POI 픽스처 정규화, 1글자 입력 시 호출 안 함
- 브라우저에서 "강남역" 검색 → 선택 → 출발·도착 표시, 스왑 동작

---

## M5. 지도 겹쳐보기 + 비교 카드 — F3, F4 ✅
> 목표: 비교 버튼을 누르면 두 경로가 한 지도와 카드에 나온다. (M3 필요, 픽스처 모드로 키 없이 확인 가능)

- [x] `components/map/MapAdapter.ts` 인터페이스(`drawRoute`, `addMarker`, `fitBounds`, `openPopup`)
- [x] `NaverMapAdapter.ts`: 네이버 Dynamic Map JS SDK 구현 (컴포넌트는 SDK 직접 호출 금지). SDK를 못 쓰면 `SvgMapAdapter` 간이 지도로 대신
- [x] `MapView`: 두 폴리라인(네이버 초록, TMAP 파랑), 출발/도착 마커, 겹침 구간은 굵기 차이(네이버 굵게 아래·TMAP 가늘게 위), 중간 지점 시간 말풍선
- [x] `CompareBar` / `RouteCard`: 소요시간·도착예정시각·거리·통행료, "N분 빠름" 배지, "API 기준 경로" 표기
- [x] 카드 탭 → 해당 경로 강조, 다른 경로 흐리게
- [x] 한쪽 실패 시 실패 카드에 안내 문구

**완료 기준**
- `USE_FIXTURES=1 npm run dev`에서 두 경로·카드가 표시되고 카드 탭 강조 동작
- MapAdapter를 목으로 바꾼 컴포넌트 테스트(`drawRoute` 2회 호출 확인)

---

## M6. 경로 옵션 전환 — F2-1 ✅
> 목표: 지도 아래 버튼으로 옵션별 경로를 전환한다. (M5 필요)

- [x] `OptionButtons`: `routeOptions.ts`에서 "같이 비교 / 네이버 / TMAP" 줄 자동 생성
- [x] 공통 옵션 → 두 경로 교체, 한쪽 옵션 → 그 경로 하나만 표시(카드 1장)
- [x] 이미 받은 옵션은 즉시 전환, 아니면 클릭 시 lazy 호출 + 로딩 표시
- [x] 선택된 버튼 강조
- [x] "큰길"은 두 앱 옵션 성격이 달라 네이버만 "편한길", TMAP만 "큰길(초보)"로 분리 (2026-11-25 사용자 결정)
- [x] 2026-11-26 옵션을 실제 앱 이름에 맞춤: 같이 비교 추천·무료, 네이버 큰길(`tracomfort`), TMAP 시간·고속도로·거리. 앱에 없는 편한길·자동차전용 회피·큰길(초보) 제거, 행 라벨 "만" 삭제
- [x] 2026-11-26 옵션을 API 기준으로 확정(사용자가 목록에서 고름): 같이 비교 추천·무료·빠른길, 네이버 편한길, TMAP 고속도로우선·최단거리

**완료 기준**
- 단위 테스트: `routeOptions.ts`의 옵션 하나를 "한쪽만"→"공통"으로 옮기면 버튼 줄이 바뀜
- 브라우저: 추천→시간 처음 전환 시 `/api/routes` 1회(네이버 시간 경로는 첫 비교 묶음 결과를 쓰고 TMAP 시간 경로만 조회, DESIGN 3.5), 이후 같은 검색에서 다시 전환하면 추가 호출 없음. 고속도로 클릭 시 TMAP만 표시

---

## M7. 주유소 API (`/api/stations`) — F5 서버 ✅
> 목표: 경로를 주면 500m 이내 주유소 목록이 나온다. (M2 필요, UI와 독립)

- [x] `lib/server/providers/opinet.ts`: `aroundAll.do` 호출 (좌표 KATEC 변환은 `lib/shared/geo.ts`에서만)
- [x] `POST /api/stations` `{routes: [{provider, path}], fuel}` → `RouteStations[]` (두 경로 한 요청)
  - [x] 조회 중심점별 호출(동시성 5), ID 중복 제거, WGS84 변환
  - [x] 경로까지 500m 초과 제외, `distAlongRouteM` 계산·정렬
  - [x] 중심점(좌표 3자리 반올림)+유종 키로 10분 캐시
- [x] 오피넷 일일 한도(**하루 300회**)에 맞춰 샘플 간격·최대 점수·반경 재설계 (`lib/shared/config.ts`) — 반경 5km(실측 최대), 두 경로 공유 중심점, 1회 최대 12건, 서버 하루 280회 예산 (DESIGN 3.3)

**완료 기준**
- 단위 테스트: 오피넷 픽스처 정규화, 중복 제거, 500m 필터, 캐시 적중 시 재호출 없음
- `curl`로 서울역→강남역 경로를 넣어 주유소 목록 확인 (실키 / 픽스처 모드)

---

## M8. 주유소 지도 · 목록 UI — F5 화면 ✅
> 목표: 경로별 주유소를 지도와 하단 시트에서 본다. (M5, M7 필요)

- [x] "주유소 보기" 버튼을 눌렀을 때만 조회(로딩 표시). 옵션 전환 시 주유소 표시를 지우고 다시 누르면 현재 경로 기준으로 조회
- [x] 경로 색 마커, 두 경로 공유 주유소는 양쪽 색 테두리
- [x] `StationPopup`: 상호·브랜드·선택 유종 가격·조회 시각(오피넷 응답에 기준시각 없음)·경로별 위치
- [x] `FuelToggle`(경유/휘발유/LPG), 경로별 최저가 하이라이트
- [x] `StationSheet`: 경로별 목록, 가격순/가까운 순 정렬
- [x] 지도에는 경로별 최저가 3곳만 TMAP식 `[상표] 경 1,798` 말풍선 + 1등 "최저" 탭, 목록 맨 위 "가는 길 최저가" 요약 (2026-11-25 사용자 요청)
- [x] TMAP 앱과 주유소가 다른 원인 수정: 긴 경로 일부만 조회(중심점 12→40), 진행 방향 오른쪽만, 고속도로에서는 같은 방향 휴게소만. 최저가 TOP5 먼저, 두 번째 보기는 "전체"(가는 길의 모든 주유소) (2026-11-26 사용자 요청)
- [x] 장애 격리: 한쪽 경로 실패 시 된 쪽만 보이기, 이상한 응답·화면 오류가 다른 부분으로 번지지 않게 (2026-11-26 사용자 요청)
- [x] 지도 아래 전국 평균가(`/api/prices`, 오피넷 avgAllPrice) 항상 표시, 실패 시 숨김. 경로 주유소 찾기는 반경 검색 유지(DESIGN 3.3 재검토) (2026-11-26 사용자 요청)
- [x] 주유소 보기 "기본"(경로 전체 주유소) / "최저가 TOP5"(경로별 싼 5곳) 전환, 추가 호출 없음. 유종은 경유를 맨 앞·기본값 (2026-11-26 사용자 요청)

**완료 기준**
- 픽스처 모드에서 마커 클릭 → 팝업, 유종 전환 → 최저가 변경, 시트 정렬 전환
- 단위 테스트: 최저가 선택·정렬 로직

---

## M9. 앱으로 안내 (딥링크) — F6 ✅ (실기기 확인 남음)
> 목표: 카드와 주유소 팝업에서 앱 길안내로 넘긴다. (M5 필요, M8 있으면 경유 버튼까지)

- [x] `lib/route/deeplink.ts`: 네이버 `nmap://route/car`(경유지 `v1*`), TMAP `tmap://route` — 스킴은 `lib/shared/config.ts`에서
- [x] 카드 아래 "네이버지도로 안내" / "TMAP으로 안내" 버튼 (출발이 현재 위치면 출발지를 비워 앱이 현재 위치 사용)
- [x] 팝업 "여기 들러서 안내"(주유소 경유)
- [x] 앱 미설치 시 스토어 폴백: 안드로이드는 `intent://`(카카오톡 인앱 포함), iOS는 1.5초 뒤 화면이 그대로면 App Store

**완료 기준**
- 단위 테스트: 좌표·이름 → URL 생성(인코딩 포함)
- 실기기(iOS/Android)에서 두 앱 길안내 열림 확인 → DESIGN.md 8장 URL Scheme 항목 체크

---

## M10. 배포 · 실기기 점검
> 목표: Vercel에서 실제 키로 전체 흐름이 동작한다.

- [x] 배포 준비: `scripts/smoke.sh`(장소→경로→주유소 전체 확인), 미리보기용 fixtures 포함, 기본 보안 헤더, README 배포 절차
- [x] 로컬 프로덕션 빌드에서 실키·픽스처 모드 둘 다 `smoke.sh` 통과 (2026-11-25)
- [ ] (사용자) Vercel 프로젝트 생성, 환경 변수 등록, NCP Maps 앱 Web 서비스 URL에 배포 주소 추가
- [ ] 약관 확인 결과 반영 (네이버 지도 위 TMAP 경로, 유가 표시·캐싱) — 문제 시 MapAdapter 교체 검토
- [ ] (사용자) 모바일 실기기 점검: 레이아웃, 현재 위치 권한, 네이버 지도 표시, 딥링크(TMAP 스킴·네이버 경유지)
- [x] 레이트리밋·캐시·오피넷 하루 예산은 인스턴스 메모리 기준임을 README에 기록 — 사용자가 늘면 Upstash Redis 등으로 교체

**완료 기준**
- 배포 URL에서 서울역→강남역 비교 → 옵션 전환 → 주유소 → 앱 안내까지 동작 (DESIGN.md 9장 검증 계획)

---

## M11. 경로 CCTV — F8 (2026-12-08)
- [x] `ENDPOINTS.itsCctv`·`CCTV_SEARCH`(검증 전 가정), `ITS_API_KEY`(.env.example·키 노출 검사 목록)
- [x] `lib/server/providers/its.ts`, `normalizeItsCctv`, `lib/cctv/{cctvService,cctvRequest,cctvView,useCctvs}`, `POST /api/cctv`
- [x] 지도 오른쪽 위 CCTV 버튼, 아이콘(`CctvLayer`), 아래 시트(`CctvSheet`, 이전·다음), HLS 재생(`CctvPlayer`, hls.js 지연 로드), `MapAdapter.panTo`
- [x] 테스트 `tests/cctv/` (정규화는 문서 형태 입력 — 실응답 픽스처로 바꿀 것)
- [ ] (사용자) ITS 오픈API 키 발급 → `.env.local`·Vercel 에 `ITS_API_KEY`
- [ ] `bash scripts/check-its.sh`, `TYPE=its bash scripts/check-its.sh` 로 실응답 확인 → `fixtures/its/`, `normalizeItsCctv`·`CCTV_SEARCH` 맞추고 `verified: true`, DESIGN 8장 체크
- [ ] 실기기 영상 재생 확인 (iOS Safari, 안드로이드 Chrome)
- [ ] (2단계) 시내 도로 CCTV: 도시교통정보센터(UTIC)

## 의존 관계 요약
| 마일스톤 | 먼저 필요한 것 |
|---|---|
| M0 | — |
| M1, M2 | M0 (둘은 병행 가능) |
| M3 | M1, M2 |
| M4 | M0, M1(POI 픽스처) |
| M5 | M3 |
| M6, M9 | M5 |
| M7 | M1, M2 (경로 UI와 병행 가능) |
| M8 | M5, M7 |
| M10 | 나머지 전부 |

| README 진행 상황 | 마일스톤 |
|---|---|
| API 키 발급 및 동작 확인 | M1 |
| 프로젝트 초기 세팅 | M0, M2 |
| 경로 비교 · 지도 표시 | M3, M4, M5 |
| 옵션 전환 | M6 |
| 주유소 표시 | M7, M8 |
| 앱 딥링크 · 배포 | M9, M10 |
