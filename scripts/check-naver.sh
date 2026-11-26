#!/usr/bin/env bash
# 네이버 Directions 5 동작 확인 + 픽스처 저장 (TODO.md M1)
# 사용: bash scripts/check-naver.sh
source "$(dirname "$0")/_common.sh"
require_key NAVER_MAPS_KEY_ID
require_key NAVER_MAPS_KEY

URL="https://maps.apigw.ntruss.com/map-direction/v1/driving"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT

call() {
  local options="$1" name="$2"
  local status
  status=$(curl -sS -o "$TMP" -w "%{http_code}" -G "$URL" \
    --data-urlencode "start=$ORIGIN_LNG,$ORIGIN_LAT" \
    --data-urlencode "goal=$DEST_LNG,$DEST_LAT" \
    --data-urlencode "option=$options" \
    -H "x-ncp-apigw-api-key-id: $NAVER_MAPS_KEY_ID" \
    -H "x-ncp-apigw-api-key: $NAVER_MAPS_KEY")
  echo "[$options] HTTP $status"
  jq -c '{code, message}' "$TMP"
  jq -r '.route // {} | to_entries[] | "  \(.key): \(.value[0].summary.distance)m, \(.value[0].summary.duration / 1000 | floor)s, 통행료 \(.value[0].summary.tollFare)원"' "$TMP"
  [[ "$status" == 200 ]] && save_fixture "$TMP" "$ROOT/fixtures/naver/$name.json"
}

# 첫 화면용 3옵션 묶음 (DESIGN 3.5)
call "traoptimal:trafast:traavoidtoll" "seoul-gangnam_default3"
# 나머지 옵션
call "tracomfort:traavoidcaronly" "seoul-gangnam_comfort-avoidcaronly"

# 경유지 (2026-11-26 추가): 서울역 → 용산역 → 강남역. waypoints=lng,lat|lng,lat (최대 5)
status=$(curl -sS -o "$TMP" -w "%{http_code}" -G "$URL" \
  --data-urlencode "start=$ORIGIN_LNG,$ORIGIN_LAT" \
  --data-urlencode "goal=$DEST_LNG,$DEST_LAT" \
  --data-urlencode "waypoints=126.9648,37.5298" \
  --data-urlencode "option=traoptimal" \
  -H "x-ncp-apigw-api-key-id: $NAVER_MAPS_KEY_ID" \
  -H "x-ncp-apigw-api-key: $NAVER_MAPS_KEY")
echo "[경유지 traoptimal] HTTP $status"
jq -c '{code, message, summary: .route.traoptimal[0].summary, waypointGuides: [.route.traoptimal[0].guide[]? | select(.type == 87)]}' "$TMP"
[[ "$status" == 200 ]] && save_fixture "$TMP" "$ROOT/fixtures/naver/seoul-yongsan-gangnam_traoptimal.json"
