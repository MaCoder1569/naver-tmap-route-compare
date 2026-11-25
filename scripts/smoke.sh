#!/usr/bin/env bash
# 배포 주소(또는 로컬)에서 전체 흐름 확인 (DESIGN 9장): 장소 검색 → 경로 비교 → 주유소
# 사용: bash scripts/smoke.sh https://<배포 주소>     (기본 http://localhost:3000)
# ⚠️ 주유소 단계는 오피넷을 3~4회 호출한다 (하루 300회 한도). 건너뛰려면 SKIP_STATIONS=1
set -euo pipefail
BASE="${1:-http://localhost:3000}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

echo "1) 장소 검색: 강남역"
curl -fsS -G "$BASE/api/places" --data-urlencode "q=강남역" -o "$TMP/places.json"
node -e 'const d=require(process.argv[1]); if(!d.places?.length) throw new Error("결과 없음"); console.log("   ", d.places.length+"곳, 첫 결과:", d.places[0].name)' "$TMP/places.json"

echo "2) 경로 비교: 서울역 → 강남역"
curl -fsS -X POST "$BASE/api/routes" -H 'content-type: application/json' \
  -d '{"origin":{"lng":126.9707,"lat":37.5547},"destination":{"lng":127.0276,"lat":37.4979}}' -o "$TMP/routes.json"
node -e '
const d=require(process.argv[1]);
for (const r of d.results) console.log("   ", r.provider, r.option, Math.round(r.durationSec/60)+"분", (r.distanceM/1000).toFixed(1)+"km");
for (const e of d.errors) console.log("    실패:", e.provider, e.options.join(","), e.message);
const rec = d.results.filter(r => r.option === "recommend");
if (rec.length !== 2) throw new Error("추천 경로가 두 개가 아님");
require("fs").writeFileSync(process.argv[2], JSON.stringify({ fuel: "gasoline", routes: rec.map(r => ({ provider: r.provider, path: r.path })) }));
' "$TMP/routes.json" "$TMP/stations-body.json"

if [[ "${SKIP_STATIONS:-}" == 1 ]]; then echo "3) 주유소: 건너뜀"; exit 0; fi
echo "3) 주유소 (휘발유, 경로 500m 이내)"
curl -fsS -X POST "$BASE/api/stations" -H 'content-type: application/json' --data @"$TMP/stations-body.json" -o "$TMP/stations.json"
node -e '
const d=require(process.argv[1]);
for (const r of d.routes) {
  const far = r.stations.filter(s => s.distFromRouteM > 500).length;
  console.log("   ", r.provider, r.stations.length+"곳", far ? "(500m 초과 "+far+"곳!)" : "");
  if (far) process.exitCode = 1;
}
' "$TMP/stations.json"
echo "완료"
