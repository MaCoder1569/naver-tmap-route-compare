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
  - **공통 옵션**(두 앱과 두 API에 다 있는 것): 추천 · 무료 (2026-11-26 앱 기준으로 재정리, 3.5) → 누르면 두 회사의 해당 옵션 경로로 지도·카드가 함께 바뀌어 비교
  - **한쪽만 있는 옵션**: 회사별 줄에 따로 버튼 → 누르면 그 경로 **하나만** 지도에 표시(다른 회사 경로 숨김, 카드도 1장)
  - 선택된 옵션 버튼 강조, 주유소도 현재 표시 중인 경로 기준으로 다시 계산
  - 옵션 매핑은 3.5 참조
- **F3 한눈에 비교 (상단 요약 바):**
  - 두 경로를 색으로 구분(네이버=초록, TMAP=파랑)한 카드 2장
  - 소요시간 · 도착예정시각 · 거리 · 통행료, 더 빠른 쪽에 "N분 빠름" 배지
- **F4 지도 겹쳐보기:** 한 지도에 두 폴리라인 + 출발/도착 마커. 두 경로를 함께 보일 때는 진행 방향 기준 네이버 왼쪽·TMAP 오른쪽으로 몇 px 옮겨 나란히 그린다(겹치는 구간도 어느 경로인지 구분). 서행(주황)·정체(빨강) 구간을 처음부터 각 경로 선 안쪽에 덧칠(카드로 강조하면 그 경로에만) — 원활은 경로 원래 색(네이버 초록과 겹치지 않게)
  - 카드 탭 시 해당 경로 강조(굵게/불투명), 다른 경로 흐리게
  - 각 경로 중간 지점에 시간 말풍선 라벨("네이버 32분", "TMAP 29분")
  - 두 경로가 겹치는 구간도 둘 다 보이게: 네이버를 굵게 아래, TMAP을 가늘게 위에 그린다(M5 구현. 미터 단위 오프셋은 줌에 따라 1px도 안 되거나 너무 벌어져서 굵기 차이로 바꿈)
- **F5 경로별 주유소:** (버튼을 눌렀을 때만 조회)
  - 각 경로 주변(기본 경로에서 500m 이내) 주유소를 경로 색상의 마커로 표시
  - 마커 클릭 → 팝업: 상호, 브랜드, 휘발유/경유/LPG 가격, 기준시각, "여기 들르기"(경유지로 앱 길안내)
  - 유종 선택 토글(경유/휘발유/LPG, 기본 경유), 경로별 **최저가 주유소 하이라이트**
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
  traffic?: { from: number; to: number; level: 'smooth' | 'slow' | 'jam' }[]; // path 인덱스 구간별 혼잡도
  highways?: { from: number; to: number }[]; // path 인덱스 고속도로 구간 (주유소 방향 판정, 3.3)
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
- 네이버 SDK를 못 불러오면(키 없음, 도메인 미등록, 네트워크 차단) 배경 없이 경로·마커만 그리는 간이 지도(`SvgMapAdapter`)로 대신하고 안내 문구를 띄운다. 네이버 인증 실패(`navermap_authFailure`)는 스크립트 로딩이 끝나고 지도를 만든 뒤에 올 수 있어서, 그때도 네이버 지도를 치우고 간이 지도로 바꾼다. 네이버 SDK 호출이 오류를 던져도(`NaverMapAdapter`가 모든 SDK 호출을 감쌈) 같은 방식으로 간이 지도로 바꾸고 오류 내용을 안내 문구에 보여 준다. 지도·주유소 레이어는 `MapErrorBoundary`로 감싸 지도 오류가 페이지 전체를 오류 화면으로 만들지 않게 한다. SDK 주소 파라미터 `ncpKeyId`는 실기기에서 확인 필요(`lib/config.ts` `NAVER_MAP_SDK`)
- 주유소는 "가는 길 최저가"를 알려는 용도(2026-11-25 사용자, 2026-11-26 다시 확인: 모든 주유소 값이 아니라 가는 길에 가장 싼 몇 곳). 주유소 보기는 두 가지이고 **최저가 TOP5가 먼저·기본**(2026-11-26 사용자): **최저가 TOP5** = 경로별 가격이 낮은 순 5곳만 지도와 목록(순위 표시)에, **구간별 최저가** = 서로 가까이 모인 주유소는 그중 가장 싼 1곳만 지도에(목록은 전체, 가격순/가까운 순). 모였다고 보는 거리는 경로 길이의 1/25(1.5~12km, `STATION_MAP.cluster*`). 두 경로에 같은 주유소는 지도에 하나만(양쪽 색 테두리). 두 보기는 같은 결과로 전환해 오피넷을 다시 부르지 않는다. 말풍선은 TMAP처럼 `[상표] 경 1,798`, 경로별 1등에는 빨간 "최저" 탭. 목록에서 고른 곳은 지도에 띄운다. 목록 맨 위에 경로별 최저가 요약. 상표는 로고 대신 짧은 글자 배지(`lib/config.ts` `BRAND_BADGE`). 유종 토글은 경유를 맨 앞·기본값으로. 주유소 팝업의 앱 버튼은 "네이버지도 연결 / TMAP 연결"(2026-11-26 사용자).

### 3.3 경로 주변 주유소 찾기 알고리즘 (`/api/stations`, M7에서 하루 300회 한도에 맞춰 재설계)
1. 화면에 보이는 경로(1~2개)를 **한 요청으로** 받는다. 두 경로를 함께 덮는 **조회 중심점**을 만든다(`lib/geo.ts` `coverCenters`): 경로를 500m 간격으로 걸으며 아직 덮이지 않은 샘플을 만나면 그 앞 경로 위에 중심점을 둔다. 샘플을 덮는 반경은 **4.25km**(반경 5km − 경로 허용 500m − 샘플 간격의 절반 250m): 샘플 사이의 점도 가까운 샘플에서 250m 안이라, 경로 위 모든 점이 중심점 4.5km 안에 들고 경로 500m 안 주유소는 모두 5km 조회 안에 든다(2026-11-25 사용자 재현: 샘플 간격만큼 빈틈이 있어 490m 주유소가 빠지던 문제 수정). 중심점은 캐시 키와 같은 소수 3자리 반올림 좌표로 조회하고, 반올림으로 움직이는 거리(최대 약 71m)만큼 안쪽에 둔다. 중심점 간격은 약 8.4km, 두 경로가 겹치는 구간은 중심점을 함께 쓴다.
2. 각 중심점을 KATEC으로 변환 → 오피넷 `aroundAll.do`(반경 **5km**, 유종 지정) 호출, 동시성 5개로 제한.
3. 결과를 주유소 ID로 중복 제거 → WGS84로 변환.
4. turf `pointToLineDistance`로 경로별 거리 계산, **500m 초과 제외**, `distAlongRouteM` 순 정렬. 그리고 **가는 길에 들를 수 있는 곳만** 남긴다(2026-11-26 사용자: TMAP 앱과 결과가 다름 → 헬리오시티→안동역 실제 응답으로 원인 확인, `stationsAlong`):
   - 진행 방향 **오른쪽**만(우측통행이라 왼쪽은 차를 돌려야 함). 경로에서 15m 안은 좌표 오차로 보고 방향을 따지지 않는다.
   - **고속도로 구간**이면 휴게소 주유소만: 이름에 "휴게소"나 "(…방향)"이 있거나 상표가 고속도로알뜰(RTX). 고속도로 옆 500m 안 일반도로 주유소는 고속도로를 나가야 들를 수 있어 뺀다. 반대 방향 휴게소는 왼쪽이라 위 규칙으로 빠진다(실측: 치악(춘천방향) 왼쪽 33m, 치악(부산방향) 오른쪽 54m).
   - 고속도로 구간은 경로 결과의 `highways`(path 인덱스 구간): TMAP `roadType` 0·1, 네이버는 `section` 이름이 "…고속도로"인 구간(`lib/config.ts` `HIGHWAY`). 구간 정보가 없으면 방향만 본다.
   - 결과(경유, 2026-11-26): 바꾸기 전 23곳(시내·반대 방향·고속도로 옆 일반도로 포함, 일부 구간만 조회) → 바꾼 뒤 8~9곳(하남드림·경기광주(원주방향)·양평휴게·치악(부산방향)·단양팔경(부산) 등). TMAP 앱 화면의 1,838·1,848·1,829·최저 1,817과 같다.
5. 두 경로가 공유하는 주유소는 공통 표시(양쪽 색 테두리, 화면에서 ID로 판단).
6. 캐시: 중심점(좌표 3자리 반올림)+유종 키로 10분 캐시. 같은 중심점을 다른 요청이 부르는 중이면 그 호출을 기다리고, 하루 호출 수는 필요한 만큼 부르기 전에 한꺼번에 예약하고, 다른 요청이 대신 불러 줘서 쓰지 않은 예약은 돌려준다. 시작할 때 캐시에 있던 중심점이 기다리는 사이 만료돼 다시 불러야 하면 그 자리에서 예산을 확인하고 센다(2026-11-25 사용자 재현: 이 경우 예산 없이 불러 281회가 되던 문제 수정). 브라우저는 **지금 검색(출발·도착) 하나에서 받은 결과만** 메모리에 들고 있다(2026-11-25 사용자 결정, 시간 제한·localStorage 없음). 경로 옵션별 결과와 (경로, 유종)별 주유소 결과를 그 검색 동안 재사용해 옵션 전환, 주유소 숨겼다 다시 보기, 유종 전환은 서버를 다시 부르지 않는다. 출발지나 도착지를 바꾸거나 다시 비교하면 모두 버리고 새로 받는다. 장소 자동완성도 마지막 검색어의 결과 하나만 들고 있다.
7. 호출 수 제한: 주유소 보기 1회 최대 **40곳**(두 경로 합계, 약 330km 경로까지 빈틈 없음. 넘으면 고르게 골라 일부 구간만 조회하고 `partial` 표시). 2026-11-26 전에는 12곳이라 218km 경로(헬리오시티→안동역, 중심점 약 26곳)가 절반만 조회돼 TMAP 앱에 보이는 휴게소가 빠졌다. 혼자 하루 몇 번 쓰므로 호출보다 빈틈 없는 쪽을 택함(사용자). 서버가 한국 날짜 기준 하루 호출 수를 세어 **280회**를 넘으면 부르지 않는다(서버 인스턴스 메모리 기준).
- 서울역→강남역 실측: 두 경로 합쳐 중심점 3~4곳 → 오피넷 3~4회 (기존 설계는 최대 80회).
- 주유소는 **사용자가 "주유소 보기"를 눌렀을 때만** 불러온다(오피넷 하루 300회 한도, 2026-11-25 사용자 결정). 경로를 바꾸면 기존 주유소 표시는 지우고, 다시 누르면 현재 경로 기준으로 불러온다(로딩 표시).
- 2026-11-26 재검토(사용자 요청: 오피넷 API 목록 조합으로 더 정확하고 낭비 없이): 반경 검색(`aroundAll.do`)을 그대로 쓴다.
  - "기본" 보기는 경로 500m 안 주유소가 **전부** 필요한데, 위치로 전부를 주는 API는 반경 검색뿐이다.
  - 지역별 최저가(`lowTop10.do`, Top20)는 시군구 전체에서 싼 20곳이라 경로 옆인데 그 구의 20위 밖인 주유소가 빠지고(TOP5도 틀릴 수 있음), 경로가 지나는 시군구를 알려면 역지오코딩 호출과 지역코드(`areaCode.do`)가 더 필요하다. 상세정보(`detailById.do`)는 주유소마다 1회라 더 비싸다.
  - 사용자는 혼자 하루 몇 번 쓰므로 호출을 더 줄이기보다, 오피넷이 실패하거나 한도에 걸려도 경로 비교 등 나머지 기능은 그대로 동작하게 한다(2026-11-26 사용자).

### 3.3.1 전국 평균가 (`/api/prices`)
- 오피넷 `avgAllPrice.do`(전국 주유소 평균가격, 1회에 전 유종). 지도 바로 아래에 **주유소 보기를 누르지 않아도** 경유·휘발유·LPG 전국 평균과 전일 대비를 보여 준다(선택 유종 굵게, 2026-11-26 사용자 요청).
- 모든 사용자에게 같은 값이라 서버 메모리 1시간 캐시 + CDN `s-maxage=3600`. 반경 검색과 같은 하루 예산(280)을 쓰고, 실패하면 5분 동안 다시 부르지 않는다. 화면은 실패 시 평균가 줄만 숨기고 알림은 띄우지 않는다.

### 3.4 서버 API
- `GET /api/places?q=` → `{places: [{id,name,address,lng,lat}]}` (실패 시 `{places: [], error}`, 300ms 디바운스, 2글자 이상)
- `POST /api/routes` `{origin, destination}` → `{results: RouteResult[], errors}` (`Promise.allSettled`, 타임아웃 5s, 60s 캐시)
- `GET /api/prices` → `{date, prices: {diesel|gasoline|lpg|premium: {price, diff}}, fetchedAt}` (전국 평균가, 1시간 캐시)
- `POST /api/stations` `{routes: [{provider, path}], fuel}` → `{routes: RouteStations[], fuel, partial, fetchedAt}` (두 경로가 조회 중심점을 함께 쓰도록 한 요청으로, IP당 분당 5회)
- IP 기준 레이트리밋(분당 10회 비교)으로 유료 과금 폭주 방지
- 장애 격리(2026-11-26 사용자: "하나 때문에 장애가 번지지 않게, 되는 것만 나오게"): 외부 API마다 실패를 따로 받아 그 부분만 뺀다.
  - 경로: 한쪽만 실패하면 된 쪽 카드만 크게 두고 실패는 카드 아래 한 줄 안내. 둘 다 실패하면 실패 카드. 앱 안내 버튼·지도도 된 경로만.
  - 장소 검색 실패는 자동완성 칸 안내만, 주유소 실패는 버튼 아래 안내만, 전국 평균가 실패는 줄을 숨김. 지도 SDK 실패는 간이 지도로.
  - 서버는 오류를 JSON(`{error}`)으로 돌려주고, 브라우저는 JSON이 아니거나 모양이 다른 응답도 오류 문구로 바꾼다. 평균가 줄·주유소 목록·지도는 각각 오류 경계(`SectionBoundary`, `MapErrorBoundary`) 안에서 그려 화면 오류가 페이지 전체로 번지지 않는다.

### 3.5 경로 옵션 매핑 (문서 확인 후 확정)
| 버튼 | 네이버 `option` | TMAP `searchOption` | 표시 |
|---|---|---|---|
| 추천 | `traoptimal` (실시간 최적) | `0` 교통최적+추천 | 같이 비교 |
| 무료 | `traavoidtoll` (무료 우선) | `1` 무료우선 | 같이 비교 |
| 큰길 | `tracomfort` (실시간 편한 길) | — | 네이버 |
| 시간 | — | `2` 최소시간 | TMAP |
| 고속도로 | — | `4` 고속도로우선 | TMAP |
| 거리 | — | `10` 최단거리 | TMAP |

- **2026-11-26 앱 기준으로 재정리 (사용자 요청: 앱에 있는 옵션 이름으로, 억지로 묶지 말 것).**
  - 앱 화면의 옵션: 네이버지도 앱 = 추천 · 큰길우선 · 거리우선 · 무료우선, TMAP 앱 = 추천 · 시간 · 고속도로 · 거리 · 무료.
  - 네이버 Directions 5 `option` 값은 문서 기준 5개뿐: `traoptimal` 실시간 최적(기본), `trafast` 실시간 빠른 길, `tracomfort` 실시간 편한 길, `traavoidtoll` 무료 우선, `traavoidcaronly` 자동차 전용 도로 회피 우선 ([문서](https://api.ncloud-docs.com/docs/application-maps-directions5)). **거리 옵션이 없다** → "거리"는 두 앱에 다 있지만 네이버 API로 받을 수 없어 TMAP 줄에만 둔다.
  - 이전 버튼 "편한길"·"자동차전용 회피"는 네이버 API 문서의 옵션 이름을 그대로 쓴 것, "큰길(초보)"는 TMAP API `searchOption=3`(초보) 설명에서 온 것이었다. 앱에 없는 옵션이라 뺐다(`trafast`, `traavoidcaronly`, TMAP `3`).
  - "시간"은 TMAP 앱에만 있어 TMAP 줄로 옮겼다(네이버 API `trafast`는 앱에 없는 옵션이라 쓰지 않음).
  - "큰길": 네이버 앱 "큰길우선"에 대응하는 API 값은 `tracomfort`(실시간 편한 길)뿐이라 이 값을 쓴다. 단 2026-11-25 서울역→강남역에서 앱 큰길우선 39분·11km, API `tracomfort` 46분·15.8km로 달랐다 → 같은 옵션인지 미확인(`verified: false`).
- 매핑은 `lib/routeOptions.ts` 한 곳에 설정값으로 두어, 문서 확인 결과 TMAP에도 해당 값이 있으면
  "한쪽만" → "공통"으로 옮기기만 하면 되게 함. 버튼 줄("같이 비교" / "네이버" / "TMAP")은 이 표에서 자동 생성.
- 호출 전략(비용 절약):
  - 첫 화면: "추천" 양쪽 호출. 네이버는 한 번에 3옵션까지 되므로 네이버 옵션 전부(`traoptimal:traavoidtoll:tracomfort`)를 한 요청으로 미리 받아둠 → 네이버는 옵션을 바꿔도 다시 부르지 않음
  - 나머지 옵션은 **버튼 누를 때 호출**(lazy) + 60초 캐시, 한 번 받은 옵션은 즉시 전환
- API: `POST /api/routes` body에 `options: string[]`(예: `["free"]`) 추가 → 해당 옵션의 결과만 반환

### 3.6 딥링크
- 네이버: `nmap://route/car?slat&slng&sname&dlat&dlng&dname&appname=<도메인>` (공식). 주유소 경유: `v1lat&v1lng&v1name`
- TMAP: `tmap://route?goalname&goalx&goaly` (x=경도, y=위도). 공식 문서 없음. 예전 `rGoName/rGoX/rGoY`는 안드로이드에서 무시되고 앱만 열린다는 보고(실사용자도 같은 증상, 2026-11-26)가 있어 `goal*`로 바꿈. 출발 `startname/startx/starty`는 확인 안 됨(무시되면 현재 위치 출발). 경유지 파라미터는 알려진 것이 없어 "주유소 들르기"는 TMAP에서 주유소를 목적지로 안내(버튼: "TMAP으로 주유소까지"). 실기기 확인 필요
- 출발이 "현재 위치"면 출발 파라미터를 빼서 앱이 현재 위치를 쓰게 한다. 앱은 자기 기준으로 경로를 다시 찾으므로 선택한 옵션까지 넘기지는 않는다.
- 앱 미설치 시 스토어 폴백: 안드로이드는 `intent://…#Intent;scheme=…;package=…;end`(카카오톡 등 인앱 브라우저도 처리), iOS는 1.5초 뒤 페이지가 그대로 보이면 App Store로 (M9, `lib/deeplink.ts`)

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
│ 같이 비교 [추천*][무료]           │ ← 누르면 두 경로 모두 해당 옵션으로
│ 네이버    [큰길]                  │ ← 누르면 네이버 경로만 표시
│ TMAP      [시간][고속도로][거리]   │ ← 누르면 TMAP 경로만 표시
├──────────────────────────────┤
│ 유종 [경유|휘발유|LPG]         │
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
- 첫 화면: 네이버 Directions 1(3옵션 묶음) + TMAP 경로 1, 이후 옵션 버튼 클릭마다 최대 각 1건. 오피넷은 "주유소 보기" 1회에 최대 12건(서울 시내 비교는 3~4건, 10분 캐시)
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
- [x] 오피넷 반경 최대값: **5km** (2026-11-25, `RADIUS=10000 scripts/check-opinet.sh` 1회 — 10km를 요청해도 최대 4,974m까지만, 서울역 기준 47곳)
- [x] KATEC proj4 정의(`lib/config.ts` `KATEC_PROJ`): 변환한 GS칼텍스 서계주유소 좌표가 TMAP POI 좌표와 약 4m 차이 (2026-11-25)
- [x] TMAP 경로 `roadType`(0 고속국도·1 도시고속화도로)과 네이버 `section` 이름("중앙고속도로" 등)으로 고속도로 구간 판단 가능 (2026-11-26, `fixtures/{tmap,naver}/*helio-andong*`). 오피넷 휴게소 주유소 이름: "치악(부산방향)주유소/충전소", "양평휴게주유소(원주방향)", "단양팔경(부산)주유소/충전소"(고속도로알뜰)
- [x] 오피넷 `avgAllPrice.do` 호출 확인 (2026-11-26, `fixtures/opinet/avgAllPrice.json`) — 파라미터 `code`·`out=json`. 응답 `RESULT.OIL[]`: `TRADE_DT`(YYYYMMDD), `PRODCD`(B034 고급휘발유·B027 휘발유·D047 경유·C004 실내등유·K015 부탄), `PRODNM`, `PRICE`(소수 2자리 문자열), `DIFF`(전일 대비, "+0.03"처럼 부호 포함)
- `aroundAll.do` 응답에는 가격 기준시각이 없다 → 화면에는 조회 시각을 표시
- [x] 네이버 구간 혼잡도: `route.<option>[0].section[]` 의 `pointIndex`·`pointCount`·`congestion`(1 원활·2 서행 실응답 확인, 3 혼잡은 문서 기준). section 은 주요 도로 몇 개뿐이라 나머지는 정보 없음 (2026-11-26). 도로 하나(수 km)에 값 하나라 앱의 세밀한 혼잡도와 다르게 보인다(사용자 확인, API 한계)
- [x] TMAP 구간 혼잡도(배포본에서 앱과 일치 확인, 2026-11-26): 요청 `trafficInfo: "Y"` → LineString `geometry.traffic` `[시작, 끝, 혼잡도(0~4), 속도]` 는 문서 기준. 키가 있는 환경에서 `scripts/check-tmap.sh` 로 실응답 확인·픽스처 갱신 필요. 값이 없으면 혼잡도 없이 그린다
- 소요 시간이 앱과 1~2분 다를 수 있음: API(Directions 5·TMAP 경로)는 앱과 탐색 엔진·교통 반영 시점이 달라 생기는 차이. 경로가 같아도 맞출 파라미터가 없다(출발 시각 지정 파라미터 없음). 표시는 초→분 반올림
- [ ] 약관: 네이버 지도 위 TMAP 경로 표시, 유가 데이터 표시·캐싱 허용 범위
- [ ] TMAP URL Scheme / 네이버 경유지 파라미터 실기기 검증

## 9. 검증 계획
- 각 API curl → `/api/routes`로 서울역→강남역 두 결과 확인
  → `/api/stations`가 경로 500m 내 주유소만 반환하는지 지도에서 확인 → 실기기 딥링크 확인.
