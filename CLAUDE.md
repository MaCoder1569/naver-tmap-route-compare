# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 기준 문서
- **모든 작업은 `DESIGN.md`를 기준으로 한다.** 작업 시작 전에 관련 장을 읽고, 설계와 다르게 구현해야 하면 먼저 사용자에게 알린 뒤 `DESIGN.md`도 함께 고친다.
- `DESIGN.md` 8장 체크리스트 항목(API 엔드포인트, TMAP `searchOption` 값, 오피넷 파라미터·호출 한도, 약관, TMAP URL Scheme)은 **아직 검증되지 않은 가정**이다. 이 값에 의존하는 코드는 한 곳(설정/상수)에 모으고, 확인된 내용은 `DESIGN.md`에 반영한다. 확인되지 않은 API 응답을 지어내서 구현하지 않는다.
- 진행 상황은 `README.md`의 "진행 상황" 체크리스트를 갱신한다.

## 프로젝트 개요
네이버지도(NCP Maps Directions 5)와 TMAP(자동차 경로안내)의 자동차 경로를 한 지도에 겹쳐 비교하고, 경로 옵션(추천·시간·무료·큰길 등)을 전환하며, 경로 주변 주유소 유가(오피넷)를 보여주는 모바일 우선 웹앱. 현재는 설계 단계이며 아직 코드가 없다.

## 기술 스택 (예정)
- Next.js (App Router) + TypeScript, Tailwind CSS
- 지도: 네이버 Dynamic Map(Web) JS SDK — `MapAdapter`로 감싸서 사용
- `proj4`(오피넷 KATEC ↔ WGS84 변환), `@turf/turf`(경로 샘플링, 경로까지 거리 계산)
- 배포: Vercel

## 명령어
아직 `package.json`이 없다. 프로젝트를 초기화하면 아래 표준 Next.js 스크립트를 기준으로 하고, 테스트 러너를 정한 뒤 이 섹션을 실제 명령어(단일 테스트 실행 포함)로 갱신한다.
```bash
npm install
npm run dev     # 개발 서버
npm run build   # 프로덕션 빌드
npm run lint
```

## 환경 변수
`.env.local`에 둔다(`.env*`는 gitignore, 키 이름만 `.env.example`에 기록).
`NAVER_MAPS_KEY_ID`, `NAVER_MAPS_KEY`, `TMAP_APP_KEY`, `OPINET_KEY` + 지도 JS용 네이버 클라이언트 ID(도메인 제한, 공개 가능).

## 아키텍처 (DESIGN.md 3장 요약)
```
브라우저 ──▶ Next.js Route Handlers ──▶ 외부 API
            /api/places   → TMAP POI 검색
            /api/routes   → 네이버 Directions 5 + TMAP 경로 (병렬)
            /api/stations → 오피넷 반경 주유소 (경로 샘플링)
```
- `lib/providers/{naver,tmap,opinet}.ts`: 외부 API 클라이언트. 각 공급사 응답은 바로 `lib/normalize.ts`에서 공통 모델(`RouteResult`, `GasStation`)로 변환한다. UI·API 응답에는 공급사 원본 형태를 노출하지 않는다.
- `lib/routeOptions.ts`: 옵션 버튼 ↔ 네이버 `option` / TMAP `searchOption` 매핑의 **유일한 출처**. 지도 아래 버튼 줄("같이 비교", "네이버만", "TMAP만")은 이 설정에서 자동 생성한다.
- `lib/geo.ts`: 좌표 변환·경로 샘플링·거리 계산.
- `components/map/MapAdapter.ts`: 지도 SDK 추상화(`drawRoute`, `addMarker`, `fitBounds`, `openPopup`). 컴포넌트는 SDK를 직접 호출하지 않는다(약관 문제 시 지도 엔진 교체 대비).

## 코딩 규칙
- **API 키는 서버에서만 사용한다.** 외부 API 호출은 Route Handler/`lib/providers`에서만 하고, 클라이언트 컴포넌트에서 직접 호출하지 않는다.
- 좌표는 내부적으로 항상 **WGS84 `[lng, lat]`** 순서. 오피넷 KATEC 변환은 `lib/geo.ts`에서만 한다. 시간 단위는 초(네이버 ms → s 변환), 거리는 m, 요금은 원.
- 두 공급사 호출은 `Promise.allSettled` + 타임아웃으로 처리해 한쪽이 실패해도 다른 쪽 결과를 반환한다(`errors` 배열에 실패 공급사 기록).
- 비용 제어: 경로 60초, 오피넷 10분 캐시, IP 기준 레이트리밋. 옵션 경로는 버튼 클릭 시에만 호출(lazy). 네이버는 첫 요청에 `traoptimal:trafast:traavoidtoll`을 묶어 호출.
- 색상 규칙: 네이버 = 초록, TMAP = 파랑(경로·카드·주유소 마커 공통).
- UI 문구는 한국어. API 결과는 "API 기준 경로"임을 표시한다(앱 추천경로와 다를 수 있음).
