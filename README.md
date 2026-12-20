# NaviDuo — 네이버지도 × TMAP 경로 비교

> 네이버지도와 TMAP 자동차 경로를 한 지도에서 비교하고, 가는 길의 싼 주유소를 찾아요.

출발지와 도착지를 한 번 입력하면 **네이버지도**와 **TMAP**이 추천하는 자동차 경로를 한 지도 위에 겹쳐 보여주는 모바일 웹앱입니다.
두 앱을 번갈아 열어 보지 않아도 소요시간·거리·통행료를 한눈에 비교할 수 있고, 경로를 따라 있는 주유소 중 가장 싼 곳을 찾아 바로 길안내까지 넘길 수 있습니다.

---

## 이런 분께 유용해요
- 출발 전에 "네이버가 빠를까, TMAP이 빠를까?" 매번 두 앱을 다 열어 보는 분
- 장거리 운전 중 **가는 길에 들를 수 있는** 싼 주유소를 찾는 분 (반대편 차로·골목 안 주유소는 빼고 보여줍니다)
- 통행료 없는 길, 빠른 길, 편한 길 등 옵션별 경로를 비교해 보고 싶은 분

---

## 사용 방법

### 1. 출발지 · 도착지 입력
- 장소 이름을 입력하면 검색 결과가 뜹니다. 목록에서 장소를 골라 주세요.
- **현재 위치** 버튼을 누르면 지금 있는 곳의 건물 이름이나 주소로 채워집니다.
- 바꾸기 버튼(⇅)으로 출발지와 도착지를 뒤집을 수 있습니다.

### 2. 경유지 추가 (최대 5개)
- 도착지 칸의 **+** 버튼으로 경유지 칸을 추가하고, **−** 버튼으로 뺍니다.
- 왼쪽 손잡이(⇕)를 끌어 출발·경유·도착 순서를 바꿀 수 있습니다.

### 3. 경로 비교
검색하면 지도에 두 경로가 함께 그려집니다.

| | 네이버지도 | TMAP |
|---|---|---|
| 경로 색 | 🟢 초록 | 🔵 파랑 |

- 위쪽 카드 2장에서 **소요시간 · 도착 예정 시각 · 거리 · 통행료**를 비교하고, 더 빠른 쪽에는 "N분 빠름" 표시가 붙습니다.
- 카드를 누르면 그 경로가 강조되고 다른 경로는 흐려집니다.
- 경로 위 **주황(서행) · 빨강(정체)** 은 구간별 혼잡도입니다.

### 4. 경로 옵션 바꾸기
지도 아래 버튼으로 옵션을 바꿉니다.

| 구분 | 옵션 | 동작 |
|---|---|---|
| 공통 | 추천 · 무료 · 빠른길 | 두 회사 경로가 함께 바뀌어 같은 조건으로 비교 |
| 네이버만 | 편한길 | 네이버 경로만 해당 옵션으로 변경 |
| TMAP만 | 고속도로우선 · 최단거리 | TMAP 경로만 해당 옵션으로 변경 |

- 회사별 옵션은 켜고 끄는 방식입니다. 예를 들어 "네이버 편한길 vs TMAP 추천"처럼 섞어서 비교할 수도 있습니다.
- 회사별 옵션 줄은 첫 줄 끝의 화살표로 펼치고 접습니다.

### 5. 주유소 보기
**주유소 보기** 버튼을 누르면 경로를 따라 있는 주유소와 가격이 나옵니다.

- **유종**: 경유 / 휘발유 / LPG (기본 경유)
- **보기 방식**
  - **최저가**: 경로별로 가장 싼 5곳
  - **전체**: 가는 길의 모든 주유소
  - **주변**: 현재 위치 반경 5km 안의 최저가 10곳 (위치를 못 찾으면 출발지 기준)
- **가는 길에 들를 수 있는 곳만** 보여줍니다.
  - 일반도로: 경로에서 60m 안, 진행 방향 쪽 길가 주유소
  - 고속도로: 같은 방향 휴게소 주유소 (경로에서 500m 안)
- 경로별 최저가 주유소는 지도에서 강조되고, 목록은 **가격순 / 가까운 순**으로 정렬할 수 있습니다.
- 마커를 누르면 상호, 브랜드, 선택한 유종 가격이 담긴 팝업이 뜹니다.

지도 아래에는 **전국 평균 유가**(경유·휘발유·LPG)와 전일 대비 변동이 함께 표시됩니다.

### 6. 가는 길 CCTV (지금은 꺼 둠)
> 2026-12-18부터 화면에서 뺐습니다. 배포 서버가 국가교통정보센터에 연결하지 못해서예요. 코드는 남아 있고 `lib/shared/config.ts`의 `CCTV_FEATURE.enabled`를 `true`로 바꾸면 다시 켜집니다.

지도 **오른쪽 위 CCTV 버튼**을 누르면 경로 가까이 있는 도로 CCTV 가 지도에 아이콘으로 뜹니다.

- 아이콘을 누르면 화면 아래에서 영상을 바로 볼 수 있고, **◀ 이전 / 다음 ▶** 으로 출발지부터 순서대로 넘겨 봅니다.
- 영상은 실시간이 아니며 수 초~수십 초 늦을 수 있습니다. 출처: 국가교통정보센터
- 지금은 **고속도로 · 국도** CCTV 만 나옵니다 (시내 도로는 준비 중).

### 6-1. 실시간 교통
지도 **오른쪽 위 신호등 버튼**을 누르면 지도 전체 도로에 네이버지도 실시간 교통 색이 칠해집니다. 켜면 경로 선이 도로 옆으로 비켜 그려지고, 신호등 바로 밑 **반투명** 버튼을 누르면 경로 선을 제자리에 반투명하게 볼 수 있습니다. 다시 누르면 꺼지고, 다시 켜면 마지막으로 고른 방식(반투명 여부) 그대로 나옵니다.

### 7. 앱으로 길안내
- 카드의 **네이버지도 열기 / TMAP 열기** 버튼을 누르면 해당 앱에서 바로 길안내를 시작합니다.
- 주유소 팝업에서 **네이버지도 열기 / TMAP 열기**를 누르면 그 주유소에 들렀다 가는 길안내를 시작합니다.
- TMAP 앱에는 경유지를 넘길 수 없어서, 경유지가 있으면 도착지로만 안내된다는 확인 창이 뜹니다.

> 앱 길안내는 휴대폰에 네이버지도 / TMAP 앱이 설치되어 있어야 동작합니다.

### 참고
- 표시되는 경로는 각 회사 **공개 API 기준**이라 앱에서 보는 추천 경로와 1~2분 정도 다를 수 있습니다.
- 네이버 경로의 혼잡도는 도로 단위 정보라 정확하지 않을 수 있습니다 (지도에 안내 문구 표시).

---

## 프로젝트 설명

### 사용 API
| 용도 | API |
|---|---|
| 네이버 경로 · 지도 | NAVER Cloud Platform Maps (Directions 5, Dynamic Map) |
| TMAP 경로 · 장소 검색 · 현재 위치 이름 | TMAP API (자동차 경로안내, POI 검색, 리버스 지오코딩) |
| 주유소 · 유가 · 전국 평균가 | 한국석유공사 오피넷 Open API |
| 도로 CCTV (고속도로 · 국도) | 국가교통정보센터(ITS) 오픈API `cctvInfo` (2026-12-09 응답 형식 확인) |

### 기술 스택
- **프레임워크**: Next.js 16 (App Router), React 19, TypeScript
- **스타일**: Tailwind CSS 4
- **지리 계산**: proj4 (오피넷 KATEC ↔ WGS84 좌표 변환), Turf.js (경로 샘플링 · 경로까지 거리)
- **테스트**: Vitest + Testing Library (테스트 파일 35개, 테스트 378개)
- **CI**: GitHub Actions (lint · typecheck · test · build)
- **배포**: Vercel (서울 리전)

### 구조
```
브라우저 ──▶ Next.js Route Handlers ──▶ 외부 API
            /api/places   → TMAP POI 검색 (장소 자동완성)
            /api/reverse  → TMAP 리버스 지오코딩 (현재 위치 → 장소 이름)
            /api/routes   → 네이버 Directions 5 + TMAP 경로 (병렬 호출)
            /api/stations → 오피넷 주유소 (경로를 따라 샘플링, 주변 보기)
            /api/prices   → 오피넷 전국 평균 유가
```

```
app/
  page.tsx, layout.tsx
  api/{places,reverse,routes,stations,stations/nearby,prices}/route.ts
lib/
  shared/    # 화면·서버 공통: types(공통 모델), config(검증 전 상수), brand, geo(KATEC 변환·샘플링·거리)
  server/    # 서버 전용: env(키), cache, rateLimit, normalize(공급사 응답 → 공통 모델)
    providers/   # 외부 API 클라이언트: naver, tmap, tmapPois, tmapReverse, opinet, http, fixtures
  route/     # 경로: routeOptions(옵션 매핑, 유일한 출처), routeRequest, routeService, routeFormat, deeplink, useRouteCompare
  station/   # 주유소: stationService, stationRequest, stationView, stationName, nearbyService, useStations, useNearbyStations
  place/     # 장소: placeService, reverseService, reverseGeocodeClient, location, usePlaceSearch
  price/     # 전국 평균 유가: avgPriceService, nationalAvg, useNationalAvg
components/
  RouteCompareApp.tsx   # 화면 전체를 묶는 최상위 컴포넌트
  common/    # BrandTitle, SectionBoundary, ShowMoreButton
  route/     # RouteForm, CompareBar, RouteCard, OptionButtons, AppLinks
  station/   # StationLayer, StationPopup, StationSheet, StationViewToggle, FuelToggle, NearbyLayer, NearbySheet
  price/     # NationalAvgBar
  map/       # MapView, MapAdapter(지도 SDK 추상화), NaverMapAdapter, SvgMapAdapter, MapErrorBoundary
tests/       # lib·components 와 같은 이름의 폴더로 나눔 (shared, server, route, station, place, price, map, app), helpers/
```

규칙: 기능(경로·주유소·장소·유가)별로 폴더를 나누고, 여러 기능이 같이 쓰는 것은 `shared/`, API 키를 쓰거나 서버에서만 도는 것은 `server/`에 둔다. 각 기능 폴더 안에서 `*Service`·`*Request`는 Route Handler에서 쓰는 서버 쪽, `use*`·`*Client`·`*View`·`*Format`은 화면 쪽이다.

### 설계 포인트
- **한쪽이 실패해도 동작**: 두 회사 경로는 `Promise.allSettled` + 5초 타임아웃으로 병렬 호출합니다. 한쪽이 실패하면 나머지 결과만 보여줍니다.
- **공통 모델**: 공급사 응답은 서버에서 바로 공통 형태(`RouteResult`, `GasStation`)로 바꾸고, 화면에는 원본 형태를 노출하지 않습니다. 시간은 초, 거리는 m, 요금은 원, 좌표는 WGS84 `[lng, lat]`로 통일했습니다.
- **가는 길 주유소 판정**: 경로를 500m 간격으로 샘플링해 조회 중심점을 잡고, 주유소 ID로 중복을 제거한 뒤 경로까지 거리, 진행 방향, 고속도로 구간(휴게소만), 자동차전용도로 여부로 걸러 경로상 위치 순으로 정렬합니다.
- **비용 제어**: 경로 캐시 60초, 오피넷 캐시 10분, IP당 분당 10회 레이트리밋을 둡니다. 오피넷은 하루 280회에서 호출을 멈춥니다. 옵션 경로와 주유소는 버튼을 눌렀을 때만 불러옵니다.
- **지도 엔진 교체 대비**: 컴포넌트는 지도 SDK를 직접 부르지 않고 `MapAdapter`를 거칩니다. 네이버 지도를 못 불러오면(키 없음, 도메인 미등록) 경로선만 그리는 간이 SVG 지도로 대신 보여줍니다.

---

## 개발

### 요구 사항
- Node.js 22 이상
- API 키: NCP Maps, TMAP, 오피넷, 국가교통정보센터(CCTV, 없으면 CCTV 버튼만 "키 없음" 안내)

### 환경 변수
`.env.example`을 복사해 `.env.local`에 값을 넣습니다.
```
NAVER_MAPS_KEY_ID=                 # 서버 전용
NAVER_MAPS_KEY=                    # 서버 전용
TMAP_APP_KEY=                      # 서버 전용
OPINET_KEY=                        # 서버 전용
ITS_API_KEY=                       # 서버 전용 (국가교통정보센터 CCTV)
NEXT_PUBLIC_NAVER_MAP_CLIENT_ID=   # 지도 JS (도메인 제한, 공개 가능)
USE_FIXTURES=                      # 1 이면 외부 API 대신 fixtures/ 응답 사용
```

### 실행
```bash
cp .env.example .env.local   # 키 입력
npm install
npm run dev                  # 개발 서버 (http://localhost:3000)
```

키 없이 화면과 API를 돌려 보려면 저장된 실제 응답을 씁니다.
```bash
USE_FIXTURES=1 npm run dev
```

### 검사
```bash
npm test                     # 전체 테스트
npx vitest run tests/shared/geo.test.ts   # 파일 하나만
npm run lint && npm run typecheck && npm run build
```

API 키 동작 확인 (서울역→강남역):
```bash
bash scripts/check-naver.sh
bash scripts/check-tmap.sh
bash scripts/check-opinet.sh
```

---

## 배포 (Vercel)
1. Vercel에서 이 저장소로 프로젝트를 만들고 위 환경 변수를 등록합니다 (`USE_FIXTURES`는 비워 둡니다). 비밀 키 4개(`NAVER_MAPS_KEY`, `TMAP_APP_KEY`, `OPINET_KEY`, `ITS_API_KEY`)는 **Sensitive**로 체크합니다.
2. NCP 콘솔 → Maps 앱 → **Web 서비스 URL**에 배포 주소를 추가합니다. 없으면 간이 지도가 뜹니다.
3. 배포 주소로 전체 흐름을 확인합니다 (오피넷 3~4회 사용).
   ```bash
   bash scripts/smoke.sh https://<프로젝트>.vercel.app
   ```

> 캐시 · 레이트리밋 · 오피넷 하루 호출 수는 서버 인스턴스 메모리에 있어 인스턴스가 새로 뜨면 초기화됩니다. 사용자가 늘면 Upstash Redis 같은 외부 저장소로 옮깁니다.

---

## API 키 보안
- 키는 소스 코드 · git · 빌드 결과물에 넣지 않습니다. 로컬은 `.env.local`(gitignore), 배포는 Vercel 환경 변수에만 둡니다.
- 키를 읽는 코드(`lib/server/env.ts`, `lib/server/providers/*`)는 `server-only`로 표시해, 실수로 브라우저 코드에서 불러오면 빌드가 실패합니다. 키는 응답이나 에러 메시지에도 담지 않습니다.
- 브라우저에 보이는 값은 지도용 `NEXT_PUBLIC_NAVER_MAP_CLIENT_ID` 하나뿐입니다. 네이버가 공개용으로 만든 ID이고 NCP 콘솔에서 사용 도메인을 제한하며, 이 ID만으로는 경로 API를 부를 수 없습니다.
- 키가 샜다고 의심되면 각 콘솔(NCP, SK open API, 오피넷)에서 재발급하고 Vercel 환경 변수만 바꾸면 됩니다.
- 노출 검사: `npm run build && bash scripts/check-secrets.sh` (git 추적 파일 · git 기록 · 빌드 결과물에서 키 값을 찾고, 키 값은 출력하지 않습니다)

---

## 진행 상황
- [x] 설계 및 API 키 발급 · 동작 확인
- [x] 경로 비교 · 지도 겹쳐보기 · 구간별 혼잡도
- [x] 경로 옵션 전환 (공통 / 회사별)
- [x] 장소 검색 · 현재 위치 이름 · 경유지 최대 5개
- [x] 최근 검색 10곳 · 즐겨찾기(이름 붙이기) — 기기·브라우저별 저장(localStorage)
- [x] 가는 길 주유소 · 주변 주유소 · 전국 평균 유가
- [x] 네이버지도 / TMAP 앱 길안내 연결
- [x] 배포 · 실기기 점검
- [ ] 가는 길 CCTV (고속도로 · 국도) — **12/18 꺼 둠(`CCTV_FEATURE`), Vercel→ITS 연결 실패.** 화면·서버 구현 완료, 실제 응답 형식 확인(12/09). iPhone Safari·안드로이드 영상 재생 확인 남음
- [x] 지도 실시간 교통 (네이버 TrafficLayer, GL 지도에서 동작 확인)
- [ ] 홈 화면에 설치한 앱을 주소 줄 없이 열기 (manifest `display: standalone`, 12/19) — 실기기 재설치 확인 남음

## 문서
- [설계서](./DESIGN.md)
- [구현 마일스톤](./TODO.md)
