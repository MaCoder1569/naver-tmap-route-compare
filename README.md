# NaviDuo — 네이버지도 × TMAP 경로 비교 웹앱

출발지와 도착지를 입력하면 **네이버지도**와 **TMAP**의 자동차 경로를 한 지도 위에 겹쳐 보여주는 모바일 웹앱입니다.

## 주요 기능
- **경로 비교**: 두 회사 경로를 색으로 구분해 한 지도에 표시, 소요시간·거리·통행료 비교
- **옵션 전환**
  - 같이 비교: 추천 · 무료 · 빠른길 (누르면 두 경로가 함께 바뀜)
  - 한쪽 API에만 있는 옵션: 네이버(편한길), TMAP(고속도로우선 · 최단거리) — 누르면 해당 경로만 표시. 네이버 API에는 거리 옵션이 없음
- **경로별 주유소**: "주유소 보기"를 누르면 경로 옆 주유소(일반도로 150m·고속도로 휴게소 500m 안)와 유가(경유/휘발유/LPG, 기본 경유), "최저가 TOP5"(경로별 싼 5곳, 기본)와 "전체"(가는 길의 모든 주유소), "주변"(현재 위치 반경 5km 최저가 10곳, 위치를 못 찾으면 출발지) 보기 전환, 진행 방향에서 들를 수 있는 곳만(고속도로는 같은 방향 휴게소), 경로별 최저가 강조, 가격순/가까운 순 목록
- **전국 평균 유가**: 지도 아래에 경유·휘발유·LPG 전국 평균가와 전일 대비 (오피넷, 1시간 캐시)
- **앱으로 안내**: 네이버지도 / TMAP 앱으로 바로 길안내, 주유소 들러서 안내

## 사용 API
| 용도 | API |
|---|---|
| 네이버 경로 · 지도 | NAVER Cloud Platform Maps (Directions 5, Dynamic Map) |
| TMAP 경로 · 장소 검색 | TMAP API (자동차 경로안내, POI 검색, 리버스 지오코딩) |
| 주유소 · 유가 | 한국석유공사 오피넷 Open API |

## 기술 스택
Next.js (App Router) · TypeScript · Tailwind CSS · proj4 · Turf.js · Vitest

## 환경 변수
```
NAVER_MAPS_KEY_ID=                 # 서버 전용
NAVER_MAPS_KEY=                    # 서버 전용
TMAP_APP_KEY=                      # 서버 전용
OPINET_KEY=                        # 서버 전용
NEXT_PUBLIC_NAVER_MAP_CLIENT_ID=   # 지도 JS (도메인 제한, 공개 가능)
USE_FIXTURES=                      # 1 이면 외부 API 대신 fixtures/ 응답
```
네이버 지도를 못 불러오면(키 없음, 도메인 미등록) 경로선만 그리는 간이 지도로 대신 보여준다.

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
bash scripts/check-tmap.sh    # TMAP 경로(searchOption별)·POI·리버스 지오코딩
bash scripts/check-opinet.sh  # 오피넷 반경 주유소
```

## API 키 보안
- 키는 **소스 코드·git·빌드 결과물에 넣지 않는다.** 로컬은 `.env.local`(gitignore), 배포는 Vercel 환경 변수에만 둔다.
- Vercel에 등록할 때 `NAVER_MAPS_KEY`, `TMAP_APP_KEY`, `OPINET_KEY`는 **Sensitive**로 체크한다. 저장 시 암호화되고 등록 후에는 대시보드에서도 값이 다시 보이지 않는다.
- 키를 읽는 코드(`lib/env.ts`, `lib/providers/*`)는 `server-only`로 표시해 두어서, 실수로 브라우저 코드에서 불러오면 **빌드가 실패**한다. 키는 서버에서 외부 API를 부를 때만 쓰고 응답·에러 메시지에도 담지 않는다.
- 브라우저에 보이는 값은 지도용 `NEXT_PUBLIC_NAVER_MAP_CLIENT_ID` 하나뿐이다. 네이버가 공개용으로 만든 ID라 NCP 콘솔의 Web 서비스 URL(도메인)로 쓸 곳을 제한한다. 이 ID만으로는 경로 API를 부를 수 없다(비밀 키 `NAVER_MAPS_KEY`가 필요).
- 소스 코드 안에 키를 암호화해 넣는 방식은 쓰지 않는다. 복호화 키도 같은 곳에 있어야 해서 보호가 되지 않는다. 대신 키가 서버 밖으로 나가지 않게 한다.
- 키가 샜다고 의심되면 각 콘솔(NCP, SK open API, 오피넷)에서 키를 재발급하고 Vercel 환경 변수만 바꾸면 된다. 코드는 바꿀 필요가 없다.
- 노출 검사: `npm run build && bash scripts/check-secrets.sh`. git 추적 파일·git 기록·빌드 결과물에 키 값이 있는지 찾고, 키 값은 출력하지 않는다.

## 배포 (Vercel)
1. Vercel에서 이 저장소로 프로젝트를 만들고 위 환경 변수를 등록한다 (`USE_FIXTURES`는 비워 둔다).
   비밀 키 3개는 **Sensitive**로 체크한다.
2. NCP 콘솔 → Maps 앱 → **Web 서비스 URL**에 배포 주소(`https://<프로젝트>.vercel.app`)를 추가한다. 없으면 지도 대신 간이 지도가 뜬다.
3. 배포 주소로 전체 흐름 확인 (오피넷 3~4회 사용):
   ```bash
   bash scripts/smoke.sh https://<프로젝트>.vercel.app
   ```
4. 휴대폰에서 확인: 현재 위치 권한, 지도 이동·확대, "네이버지도 연결" / "TMAP 연결" / 주유소 팝업의 앱 연결.

서버리스 주의: 캐시·레이트리밋·오피넷 하루 호출 수(280회에서 멈춤)는 서버 인스턴스 메모리에 있어 인스턴스가 새로 뜨면 초기화된다. 사용자가 늘면 Upstash Redis 같은 저장소로 옮긴다.

## 문서
- [설계서 초안](./DESIGN.md)
- [구현 마일스톤 TODO](./TODO.md)

## 진행 상황
- [x] 설계서 초안
- [x] API 키 발급 및 동작 확인 (네이버·TMAP 콘솔 무료량 확인은 남음)
- [x] 프로젝트 초기 세팅 (M0, M2 — [TODO.md](./TODO.md))
- [x] 경로 비교 · 지도 표시 (M3~M5)
- [x] 옵션 전환 (M6, "큰길"은 앱별 버튼으로 분리)
- [x] 주유소 표시 (M7~M8, 오피넷 비교 1회 3~4건)
- [x] 앱 딥링크 (M9, 실기기 확인 남음)
- [x] 구간별 혼잡도 색 (네이버 확인, TMAP은 실응답 확인 남음)
- [x] 현재 위치를 장소 이름으로 (TMAP 리버스 지오코딩, 실응답 확인 남음)
- [x] 경유지 최대 5개 (+/−, 끌어서 순서 바꾸기, 경유지 포함 실응답 확인 남음)
- [x] 주유소 "주변" 보기 (현재 위치 반경 5km 최저가 10곳, 위치를 못 찾으면 출발지)
- [x] 자동차전용도로(성남이천로 등) 옆 일반 주유소 빼기 (IC로 올라탄 국도도 고속도로처럼, 네이버는 같은 길의 TMAP 판정을 빌림)
- [x] 가는 길 주유소 확인: 일반도로는 경로 150m 안 후보를 주유소 경유 경로로 다시 물어 돌아가지 않는 곳만 (실응답으로 기준 확인 남음)
- [x] 검색 속도 개선 (서버를 서울 리전으로, 오피넷 동시 호출 10, 배포본 체감 확인 남음)
- [ ] 배포 · 실기기 점검 (M10: 배포 준비 완료, Vercel 등록과 휴대폰 확인 남음)
