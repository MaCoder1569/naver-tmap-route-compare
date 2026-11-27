#!/usr/bin/env bash
# TMAP "명칭(POI) 경로 반경 검색"(findPoiRoute)이 앱처럼 가는 길 주유소만 주는지 확인 (2026-11-27, 무료 키로 되는지도)
# 경로: 여의도 → 잠실 (대방역 앞 노들로로 올라가는 구간, 대방역 옆 네오시티 주유소가 빠지는지)
# 사용: bash scripts/check-tmap-route-poi.sh   (TMAP 호출 2~4회)
source "$(dirname "$0")/_common.sh"
require_key TMAP_APP_KEY

S_LNG=126.9246; S_LAT=37.5254   # 여의도
E_LNG=127.1001; E_LAT=37.5133   # 잠실역
ROUTE="$(mktemp)"; TMP="$(mktemp)"; trap 'rm -f "$ROUTE" "$TMP"' EXIT

status=$(curl -sS -o "$ROUTE" -w "%{http_code}" -X POST "https://apis.openapi.sk.com/tmap/routes?version=1" \
  -H "appKey: $TMAP_APP_KEY" -H "Content-Type: application/json" \
  -d "{\"startX\":\"$S_LNG\",\"startY\":\"$S_LAT\",\"endX\":\"$E_LNG\",\"endY\":\"$E_LAT\",\"reqCoordType\":\"WGS84GEO\",\"resCoordType\":\"WGS84GEO\",\"searchOption\":\"0\"}")
echo "[경로] HTTP $status"
[[ "$status" == 200 ]] || { jq -c . "$ROUTE"; exit 1; }
# 경로 좌표를 x,y_x,y 로 (중복 제거)
LINE=$(jq -r '[.features[] | select(.geometry.type=="LineString") | .geometry.coordinates[]] | map("\(.[0]),\(.[1])") | reduce .[] as $p ([]; if (length>0 and .[-1]==$p) then . else .+[$p] end) | join("_")' "$ROUTE")
echo "경로 좌표 $(tr '_' '\n' <<<"$LINE" | wc -l)개"

poi() {
  local radius="$1" direction="$2"
  status=$(curl -sS -o "$TMP" -w "%{http_code}" -X POST "https://apis.openapi.sk.com/tmap/poi/findPoiRoute?version=1" \
    -H "appKey: $TMAP_APP_KEY" -H "Content-Type: application/json" \
    -d "{\"startX\":\"$S_LNG\",\"startY\":\"$S_LAT\",\"endX\":\"$E_LNG\",\"endY\":\"$E_LAT\",\"userX\":\"$S_LNG\",\"userY\":\"$S_LAT\",\"lineString\":\"$LINE\",\"searchType\":\"category\",\"searchCategory\":\"C02\",\"radius\":\"$radius\",\"direction\":\"$direction\",\"sort\":\"distance\",\"count\":\"100\",\"reqCoordType\":\"WGS84GEO\",\"resCoordType\":\"WGS84GEO\"}")
  echo "[findPoiRoute radius=$radius direction=$direction] HTTP $status"
  if [[ "$status" != 200 ]]; then jq -c . "$TMP" 2>/dev/null || head -c 500 "$TMP"; echo; return 0; fi
  echo "응답 최상위 키: $(jq -c 'keys' "$TMP")"
  echo "첫 항목 전체:"; jq -c '[.. | objects | select(has("name") and (has("frontLat") or has("noorLat")))][0]' "$TMP"
  echo "주유소 이름 · 좌표:"
  jq -r '[.. | objects | select(has("name") and (has("frontLat") or has("noorLat")))][] | "\(.name)\t\(.frontLon // .noorLon),\(.frontLat // .noorLat)"' "$TMP"
  save_fixture "$TMP" "$ROOT/fixtures/tmap/poi-route_yeouido-jamsil_r${radius}_${direction}.json"
}

poi 1 right
poi 1 all
