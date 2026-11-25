# 네이버지도 × TMAP 경로 비교 웹앱

출발지와 도착지를 입력하면 **네이버지도**와 **TMAP**의 자동차 경로를 한 지도 위에 겹쳐 보여주는 모바일 웹앱입니다.

## 주요 기능
- **경로 비교**: 두 회사 경로를 색으로 구분해 한 지도에 표시, 소요시간·거리·통행료 비교
- **옵션 전환**
  - 같이 비교: 추천 · 시간 · 무료 · 큰길 (누르면 두 경로가 함께 바뀜)
  - 한쪽만 있는 옵션: 네이버(자동차전용 회피), TMAP(고속도로 · 거리) — 누르면 해당 경로만 표시
- **경로별 주유소**: 경로 주변 주유소 위치와 유가(휘발유/경유/LPG), 최저가 강조
- **앱으로 안내**: 네이버지도 / TMAP 앱으로 바로 길안내

## 사용 API
| 용도 | API |
|---|---|
| 네이버 경로 · 지도 | NAVER Cloud Platform Maps (Directions 5, Dynamic Map) |
| TMAP 경로 · 장소 검색 | TMAP API (자동차 경로안내, POI 검색) |
| 주유소 · 유가 | 한국석유공사 오피넷 Open API |

## 기술 스택 (예정)
Next.js (App Router) · TypeScript · Tailwind CSS · proj4 · Turf.js

## 환경 변수 (예정)
```
NAVER_MAPS_KEY_ID=
NAVER_MAPS_KEY=
TMAP_APP_KEY=
OPINET_KEY=
```

## 개발
```bash
cp .env.example .env.local   # 키 입력
npm install
npm run dev        # 개발 서버
npm test           # 테스트 (Vitest)
npm run lint && npm run typecheck && npm run build
```

키 없이 화면·API를 돌려보려면 저장된 응답을 쓴다:
```bash
USE_FIXTURES=1 npm run dev
curl -X POST localhost:3000/api/routes -H 'content-type: application/json' \
  -d '{"origin":{"lng":126.9707,"lat":37.5547},"destination":{"lng":127.0276,"lat":37.4979}}'
```

API 키 동작 확인과 테스트 픽스처 갱신(서울역→강남역):
```bash
bash scripts/check-naver.sh   # 네이버 Directions 5
bash scripts/check-tmap.sh    # TMAP 경로(searchOption별)·POI
bash scripts/check-opinet.sh  # 오피넷 반경 주유소
```

## 문서
- [설계서 초안](./DESIGN.md)
- [구현 마일스톤 TODO](./TODO.md)

## 진행 상황
- [x] 설계서 초안
- [x] API 키 발급 및 동작 확인 (무료량·한도 확인과 "큰길" 매핑 결정은 남음)
- [x] 프로젝트 초기 세팅 (M0, M2 — [TODO.md](./TODO.md))
- [ ] 경로 비교 · 지도 표시 (M3 서버 API, M4 장소 입력 화면 완료 · 지도와 비교 카드는 M5)
- [ ] 옵션 전환
- [ ] 주유소 표시
- [ ] 앱 딥링크 · 배포
