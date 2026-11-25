# 네이버지도 × TMAP 경로 비교 웹앱 — 설계서 초안 v3

## Context
출발지/도착지를 한 번 입력하면 네이버지도와 TMAP의 추천 자동차 경로를
**한 지도 위에 겹쳐서**, 소요시간·거리·통행료와 함께 한눈에 비교하고,
**각 경로를 따라 있는 주유소 위치와 유가**를 지도에서 클릭해 확인하는 모바일 웹앱.
마음에 드는 경로는 해당 앱으로 바로 길안내를 넘긴다. 작업 디렉터리는 비어 있음(신규).

## 1. 가능성 검토 — 결론: **가능**

| 항목 | 네이버 (NCP Maps) | TMAP (TMAP API) | 오피넷 (한국석유공사) |
|---|---|---|---|
| 용도 | 네이버 추천경로 | TMAP 추천경로 + 장소검색 | 주유소 위치·유가 |
| API | Directions 5 (`/driving`, 경유지 ≤5) | 자동차 경로안내 `POST apis.openapi.sk.com/tmap/routes?version=1`, POI 검색 `/tmap/pois` | 반경 내 주유소 `aroundAll.do`, 주유소 상세 `detailById.do` |
| 주요 응답 | 거리, 시간(ms), 통행료, 유류비, path | GeoJSON: totalTime(s), totalDistance, totalFare, taxiFare | 상호, 브랜드, 휘발유/경유/LPG 가격, 좌표(**KATEC**) |
| 인증 | API Key ID/Key 헤더(서버) | `appKey` 헤더(서버) | `certkey` 파라미터(서버) |
| 요금 | 구 AI NAVER API 지도는 25.7.1부터 무료량 종료 → 신규 **Maps** 상품(대표 계정 무료량) 사용 | 무료 호출량 + 유료 요금제 | 무료 (키 발급 필요, 호출 한도 확인 필요) |

### 주의할 점
1. API 결과는 앱 추천경로와 **완전히 같지 않을 수 있음**(요청 시점·개인화 차이) → "API 기준 경로" 표기.
   - 2026-11-25 서울역→강남역 실측: TMAP 앱 추천 34분·10km vs API(`searchOption=0`) 35분·11.7km, 네이버 앱 실시간 추천 35분·12km vs API(`traoptimal`) 37분·11.3km — 1~2분 차이
2. **약관 확인 필요:** 네이버 지도 위에 TMAP 경로를 겹쳐 그리는 것의 허용 여부 미확인.
   요구사항상 겹쳐보기가 핵심이므로 아래 3.2처럼 설계하되, 문제가 되면 지도 엔진만 교체할 수 있게 추상화.
3. 오피넷 좌표는 KATEC → WGS84 변환 필요(proj4).
4. 이 세션 네트워크 정책상 공식 문서를 직접 열지 못함 → 체크리스트(8장) 항목은 착수 전 확인.

## 2. 기능 요구사항 (MVP)
- **F1 입력:** 출발/도착 장소 검색 자동완성(TMAP POI) + 현재 위치 + 출발/도착 스왑
- **F2 경로 비교:** 네이버·TMAP 병렬 호출, 한쪽 실패해도 다른 쪽 표시
- **F2-1 경로 옵션 전환 (지도 아래 버튼):**
  - **공통 옵션**(양쪽에 다 있는 것): 추천 · 시간 · 무료 (큰길은 두 앱 옵션 성격이 달라 앱별 줄로 분리, 3.5) → 누르면 두 회사의 해당 옵션 경로로 지도·카드가 함께 바뀌어 비교
  - **한쪽만 있는 옵션**: 회사별 줄에 따로 버튼 → 누르면 그 경로 **하나만** 지도에 표시(다른 회사 경로 숨김, 카드도 1장)
  - 선택된 옵션 버튼 강조, 주유소도 현재 표시 중인 경로 기준으로 다시 계산
  - 옵션 매핑은 3.5 참조
- **F3 한눈에 비교 (상단 요약 바):**
  - 두 경로를 색으로 구분(네이버=초록, TMAP=파랑)한 카드 2장
  - 소요시간 · 도착예정시각 · 거리 · 통행료, 더 빠른 쪽에 "N분 빠름" 배지
- **F4 지도 겹쳐보기:** 한 지도에 두 폴리라인 + 출발/도착 마커
  - 카드 탭 시 해당 경로 강조(굵게/불투명), 다른 경로 흐리게
  - 각 경로 중간 지점에 시간 말풍선 라벨("네이버 32분", "TMAP 29분")
  - 두 경로가 겹치는 구간도 둘 다 보이게: 네이버를 굵게 아래, TMAP을 가늘게 위에 그린다(M5 구현. 미터 단위 오프셋은 줌에 따라 1px도 안 되거나 너무 벌어져서 굵기 차이로 바꿈)
- **F5 경로별 주유소:** (버튼을 눌렀을 때만 조회)
  - 각 경로 주변(기본 경로에서 500m 이내) 주유소를 경로 색상의 마커로 표시
  - 마커 클릭 → 팝업: 상호, 브랜드, 휘발유/경유/LPG 가격, 기준시각, "여기 들르기"(경유지로 앱 길안내)
  - 유종 선택 토글(휘발유/경유/LPG), 경로별 **최저가 주유소 하이라이트**
  - 하단 시트에 경로별 주유소 목록(가격순/출발지에서 가까운 순)
- **F6 앱으로 안내:** 카드별 "네이버지도로 안내"/"TMAP으로 안내" 딥링크
- 후속: 경유지, 출발시각 예측, 즐겨찾기

## 3. 아키텍처
```
[모바일 웹 / PWA]
   │ /api/places   /api/routes   /api/stations
   ▼
[Next.js 서버 (Route Handlers)]  키는 env 보관 · 레이트리밋 · 캐시
   ├─ naver.ts    → NCP Directions 5
   ├─ tmap.ts     → TMAP 경로 / POI
   └─ opinet.ts   → 오피넷 반경 주유소 (+ KATEC↔WGS84 변환)
```
- 스택: Next.js(App Router) + TypeScript, Tailwind, `proj4`, `@turf/turf`(경로 샘플링·거리 계산)
- env: `NAVER_MAPS_KEY_ID`, `NAVER_MAPS_KEY`, `TMAP_APP_KEY`, `OPINET_KEY`, 지도 JS용 클라이언트 ID(도메인 제한)

### 3.1 공통 데이터 모델
```ts
type Provider = 'naver' | 'tmap';
interface RouteResult {
  provider: Provider;
  durationSec: number; distanceM: number; tollFare: number;
  fuelPrice?: number; taxiFare?: number;
  path: [number, number][];   // [lng, lat] WGS84
}
interface GasStation {
  id: string; name: string; brand: string;
  lat: number; lng: number;
  prices: { gasoline?: number; diesel?: number; lpg?: number; premium?: number };
  updatedAt?: string;
  distFromRouteM: number;     // 경로까지 수직거리
  distAlongRouteM: number;    // 출발지 기준 경로상 위치
}
interface RouteStations { provider: Provider; stations: GasStation[] }
```
- 네이버: `route.<option>[0].summary` + `path` (duration ms→s) — **2026-11-25 확인**: `summary`에 `distance`(m), `duration`(ms), `tollFare`, `taxiFare`, `fuelPrice`, `departureTime`, `bbox`, `path`는 `[lng, lat]` 배열, 그 밖에 `section`(도로별 혼잡도)·`guide`(회전 안내). 픽스처 `fixtures/naver/`
- TMAP: `reqCoordType=resCoordType=WGS84GEO`, `features[0].properties` + LineString 좌표 연결

### 3.2 지도 표시
- 기본 지도: **네이버 Dynamic Map(Web)** 1개에 두 경로·주유소 마커를 모두 그림
  (국내 지도 품질·네이버 경로 표시 약관 측면에서 유리).
- `MapAdapter` 인터페이스(`drawRoute`, `addMarker`, `fitBounds`, `openPopup`)로 감싸서,
  약관 문제 시 TMAP JS SDK 또는 다른 지도로 교체 가능하게.
- 네이버 SDK를 못 불러오면(키 없음, 도메인 미등록, 네트워크 차단) 배경 없이 경로·마커만 그리는 간이 지도(`SvgMapAdapter`)로 대신하고 안내 문구를 띄운다. SDK 주소 파라미터 `ncpKeyId`는 실기기에서 확인 필요(`lib/config.ts` `NAVER_MAP_SDK`)
- 주유소 마커가 많으면 클러스터링, 줌 레벨 낮을 땐 경로별 최저가 3곳만 표시.

### 3.3 경로 주변 주유소 찾기 알고리즘 (`/api/stations`)
1. 경로 path를 turf `along`으로 **약 3km 간격 샘플점** 생성(출발·도착점 포함, 장거리면 간격 늘려 최대 40점). → `lib/geo.ts` `samplePath`
2. 각 샘플점을 KATEC으로 변환 → 오피넷 `aroundAll.do`(반경 2km, 유종 지정) 호출, 동시성 5개로 제한.
3. 결과를 주유소 ID로 중복 제거 → WGS84로 변환.
4. turf `pointToLineDistance`로 경로까지 거리 계산, **500m 초과 제외**, `distAlongRouteM` 계산 후 정렬.
5. 두 경로가 공유하는 주유소는 공통 표시(양쪽 색 테두리).
6. 캐시: 샘플점(좌표 3자리 반올림)+유종 키로 10분 캐시 → 호출 수 절약(유가는 자주 바뀌지 않음).
- 주유소는 **사용자가 "주유소 보기"를 눌렀을 때만** 불러온다(오피넷 하루 300회 한도, 2026-11-25 사용자 결정). 경로를 바꾸면 기존 주유소 표시는 지우고, 다시 누르면 현재 경로 기준으로 불러온다(로딩 표시).

### 3.4 서버 API
- `GET /api/places?q=` → `[{name,address,lat,lng}]` (300ms 디바운스, 2글자 이상)
- `POST /api/routes` `{origin, destination}` → `{results: RouteResult[], errors}` (`Promise.allSettled`, 타임아웃 5s, 60s 캐시)
- `POST /api/stations` `{provider, path, fuel}` → `RouteStations`
- IP 기준 레이트리밋(분당 10회 비교)으로 유료 과금 폭주 방지

### 3.5 경로 옵션 매핑 (문서 확인 후 확정)
| 버튼 | 네이버 `option` | TMAP `searchOption` | 표시 |
|---|---|---|---|
| 추천 | `traoptimal` (실시간 최적) | `0` 교통최적+추천 | 공통 |
| 시간 | `trafast` (실시간 빠른길) | `2` 최소시간 | 공통 |
| 무료 | `traavoidtoll` (무료 우선) | `1` 무료우선 | 공통 |
| 편한길 | `tracomfort` (편한길) | — | 네이버만 (2026-11-25: TMAP `3`과 경로 성격이 달라 공통에서 분리) |
| 큰길(초보) | — | `3` 초보(큰길 위주) | TMAP만 |
| 고속도로 | — | `4` 고속도로우선 | TMAP만 |
| 거리 | — | `10` 최단거리 | TMAP만 |
| 자동차전용 회피 | `traavoidcaronly` | — | 네이버만 |
- 매핑은 `lib/routeOptions.ts` 한 곳에 설정값으로 두어, 문서 확인 결과 TMAP에도 해당 값이 있으면
  "한쪽만" → "공통"으로 옮기기만 하면 되게 함. 버튼 줄은 이 표에서 자동 생성.
- 호출 전략(비용 절약):
  - 첫 화면: "추천" 양쪽 호출. 네이버는 한 번에 3옵션까지 되므로 `traoptimal:trafast:traavoidtoll`을 한 요청으로 미리 받아둠
  - 나머지 옵션은 **버튼 누를 때 호출**(lazy) + 60초 캐시, 한 번 받은 옵션은 즉시 전환
- API: `POST /api/routes` body에 `options: string[]`(예: `["fast"]`) 추가 → 해당 옵션의 결과만 반환

### 3.6 딥링크
- 네이버: `nmap://route/car?slat&slng&sname&dlat&dlng&dname&appname=<도메인>` (공식). 주유소 경유: `v1lat&v1lng&v1name`
- TMAP: `tmap://route?rGoName&rGoX&rGoY` (비공식 예시, 실기기 검증 필요)
- 앱 미설치 시 스토어 폴백, 인앱브라우저(카톡 등) 별도 처리

## 4. 화면 구성 (모바일 우선)
```
┌──────────────────────────────┐
│ [출발: 현재위치    ] ⇅        │
│ [도착: 강남역      ] [비교]   │
├──────────────────────────────┤
│ ● 네이버  32분 · 18.2km · 0원 │  ← 탭하면 해당 경로 강조
│ ● TMAP    29분 · 19.0km · 0원 │  "3분 빠름" 배지
├──────────────────────────────┤
│        (지도: 두 경로 겹침)    │
│   ⛽ 마커 = 경로 색상          │
│   말풍선: 네이버 32분 / TMAP 29분│
├──────────────────────────────┤
│ 같이 비교 [추천*][시간][무료]      │ ← 누르면 두 경로 모두 해당 옵션으로
│ 네이버만  [편한길][자동차전용 회피] │ ← 누르면 네이버 경로만 표시
│ TMAP만    [큰길(초보)][고속도로][거리] │ ← 누르면 TMAP 경로만 표시
├──────────────────────────────┤
│ 유종 [휘발유|경유|LPG]         │
│ ▲ 하단 시트: 경로별 주유소 목록 │
│   최저가 ⛽ OO주유소 1,659원   │
└──────────────────────────────┘
[네이버지도로 안내] [TMAP으로 안내]
```
- 주유소 팝업: 상호 · 브랜드 · 유종별 가격 · 경로상 위치(출발 후 12km) · [여기 들러서 안내]

## 5. 디렉터리 구조 (예정)
```
app/page.tsx
app/api/{places,routes,stations}/route.ts
lib/providers/{naver,tmap,opinet}.ts
lib/{normalize,geo,deeplink,cache,rateLimit,routeOptions}.ts   # geo: proj4 KATEC 변환, 샘플링
components/{PlaceInput,CompareBar,RouteCard,MapView,OptionButtons,StationPopup,StationSheet,FuelToggle}.tsx
components/map/{MapAdapter.ts,NaverMapAdapter.ts}
```

## 6. 비용·호출량 (비교 1회 기준)
- 첫 화면: 네이버 Directions 1(3옵션 묶음) + TMAP 경로 1, 이후 옵션 버튼 클릭마다 최대 각 1건 + 오피넷 최대 약 80건(경로 2개 × 최대 40점, 캐시로 감소)
- 오피넷 일일 한도가 낮으면 샘플 간격 확대 / 공통 구간 샘플 공유 / 결과 캐시로 대응

## 7. 일정 (MVP 약 2~3주)
1. 키 발급(NCP Maps, TMAP, 오피넷) + 각 API curl 검증
2. 서버 클라이언트·정규화·KATEC 변환
3. 입력/자동완성 → 비교 카드 → 지도 겹쳐보기
4. 주유소 알고리즘 + 마커/팝업/하단 시트
5. 딥링크·모바일 실기기 테스트 → 배포(Vercel)

## 8. 착수 전 확인 체크리스트
- [x] NCP 신규 Maps 상품 신청, Directions 5 엔드포인트 — `https://maps.apigw.ntruss.com/map-direction/v1/driving`, 헤더 `x-ncp-apigw-api-key-id`/`x-ncp-apigw-api-key`. 5개 옵션(`traoptimal`·`trafast`·`traavoidtoll`·`tracomfort`·`traavoidcaronly`) 모두 응답, 한 요청에 `:`로 묶기 확인 (2026-11-25, `scripts/check-naver.sh`)
- [ ] NCP Maps 무료 이용량 (콘솔에서 확인 필요)
- [x] TMAP 앱키 — SK open API에서 앱 생성 후 **TMAP 상품 사용 신청(Free)** 까지 해야 동작 (신청 전 `403 INVALID_API_KEY`, 신청 직후 몇 분간 경로 API만 403이 이어지다 풀림)
- [x] TMAP 자동차 경로 `searchOption` 0·1·2·3·4·10 모두 200 응답 (2026-11-25, `scripts/check-tmap.sh`). 서울역→강남역에서 2가 최소시간, 10이 최단거리로 의미와 일치. 응답은 GeoJSON `FeatureCollection`: `features[0].properties`에 `totalTime`(s)·`totalDistance`(m)·`totalFare`·`taxiFare`, 경로 좌표는 `LineString` feature들을 이어 붙임(구간 끝점이 다음 구간 시작점과 중복 → 정규화 때 제거). POI는 `searchPoiInfo.pois.poi[]`의 `name`, `frontLat`/`frontLon`(문자열). 검색 결과가 없으면 본문 없는 **HTTP 204**를 돌려준다(2026-11-25 확인) → 빈 목록으로 처리
- [ ] TMAP 일일 무료량 (콘솔에서 확인 필요)
- [x] (2026-11-25 결정: 앱별 버튼으로 분리) 네이버 `tracomfort` ↔ TMAP `3 초보`가 "큰길"로 묶어도 될 만큼 비슷한지 실제 경로로 비교 — 서울역→강남역 1건: 네이버 15.8km·46분(다른 옵션보다 4km 우회), TMAP 11.7km·35분(추천과 같은 거리). 표본 1건이라 결론 보류, 경로를 더 비교해 M6 전에 결정. 같은 시각 앱 화면(사용자 캡처): 네이버 앱 "큰길우선" 39분·11km로 API `tracomfort`(46분·15.8km)와 다름 → `tracomfort`가 앱의 "큰길우선"과 같은 옵션인지도 확인 필요
- [x] 오피넷 API 키 발급, `aroundAll.do` 호출 확인 (2026-11-25, `scripts/check-opinet.sh`) — 파라미터 `code`(키)·`out=json`·`x`·`y`(KATEC)·`radius`(m)·`prodcd`(B027 휘발유)·`sort`. 응답 `RESULT.OIL[]`: `UNI_ID`, `POLL_DIV_CD`(브랜드 코드), `OS_NM`, `PRICE`, `DISTANCE`(m), `GIS_X_COOR`/`GIS_Y_COOR`(KATEC)
- [x] 오피넷 일일 호출 한도: **하루 300회** (사용자 확인, 2026-11-25). 지금 설계(경로 2개 × 최대 40점 = 비교 1회 최대 80회)로는 하루 3~4번 비교에 한도가 찬다 → M7에서 샘플 수 축소·반경 확대·캐시 재사용 등으로 재설계 필요
- [x] 네이버·TMAP 무료량은 개발·테스트에 충분 (사용자 확인)
- [ ] 오피넷 반경 최대값 (문서/실측 필요)
  (KATEC proj4 정의는 `lib/config.ts` `KATEC_PROJ`에 가정값으로 둠 — 오피넷 응답 좌표를 실제 위치와 대조해 확인)
- [ ] 약관: 네이버 지도 위 TMAP 경로 표시, 유가 데이터 표시·캐싱 허용 범위
- [ ] TMAP URL Scheme / 네이버 경유지 파라미터 실기기 검증

## 9. 검증 계획
- 각 API curl → `/api/routes`로 서울역→강남역 두 결과 확인
  → `/api/stations`가 경로 500m 내 주유소만 반환하는지 지도에서 확인 → 실기기 딥링크 확인.
