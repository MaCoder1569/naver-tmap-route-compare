#!/usr/bin/env bash
# TMAP 자동차 경로(searchOption별) + POI 검색 + 리버스 지오코딩 동작 확인 + 픽스처 저장 (TODO.md M1)
# 사용: bash scripts/check-tmap.sh
source "$(dirname "$0")/_common.sh"
require_key TMAP_APP_KEY

TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT

route() {
  local opt="$1" status
  status=$(curl -sS -o "$TMP" -w "%{http_code}" -X POST "https://apis.openapi.sk.com/tmap/routes?version=1" \
    -H "appKey: $TMAP_APP_KEY" -H "Content-Type: application/json" \
    -d "{\"startX\":\"$ORIGIN_LNG\",\"startY\":\"$ORIGIN_LAT\",\"endX\":\"$DEST_LNG\",\"endY\":\"$DEST_LAT\",\"reqCoordType\":\"WGS84GEO\",\"resCoordType\":\"WGS84GEO\",\"searchOption\":\"$opt\",\"startName\":\"서울역\",\"endName\":\"강남역\",\"trafficInfo\":\"Y\"}")
  echo "[searchOption=$opt] HTTP $status"
  if [[ "$status" != 200 ]]; then jq -c . "$TMP"; return 0; fi
  jq -c '.features[0].properties | {totalTime, totalDistance, totalFare, taxiFare}' "$TMP"
  jq -c "[.features[] | select(.geometry.type == \"LineString\") | .geometry.traffic // empty] | {trafficFeatures: length, sample: .[0]}" "$TMP"
  save_fixture "$TMP" "$ROOT/fixtures/tmap/route_seoul-gangnam_opt$opt.json"
}

for opt in 0 1 2 3 4 10; do route "$opt"; done

# 경유지 (2026-11-26 추가): 서울역 → 용산역 → 강남역. passList=x,y_x,y (최대 5)
status=$(curl -sS -o "$TMP" -w "%{http_code}" -X POST "https://apis.openapi.sk.com/tmap/routes?version=1" \
  -H "appKey: $TMAP_APP_KEY" -H "Content-Type: application/json" \
  -d "{\"startX\":\"$ORIGIN_LNG\",\"startY\":\"$ORIGIN_LAT\",\"endX\":\"$DEST_LNG\",\"endY\":\"$DEST_LAT\",\"passList\":\"126.9648,37.5298\",\"reqCoordType\":\"WGS84GEO\",\"resCoordType\":\"WGS84GEO\",\"searchOption\":\"0\",\"startName\":\"서울역\",\"endName\":\"강남역\",\"trafficInfo\":\"Y\"}")
echo "[경유지 searchOption=0] HTTP $status"
if [[ "$status" == 200 ]]; then
  jq -c '{summary: (.features[0].properties | {totalTime, totalDistance}), pointTypes: [.features[].properties.pointType // empty] | unique}' "$TMP"
  save_fixture "$TMP" "$ROOT/fixtures/tmap/route_seoul-yongsan-gangnam_opt0.json"
else
  jq -c . "$TMP"
fi

status=$(curl -sS -o "$TMP" -w "%{http_code}" -G "https://apis.openapi.sk.com/tmap/pois" \
  --data-urlencode "version=1" --data-urlencode "searchKeyword=강남역" --data-urlencode "count=5" \
  -H "appKey: $TMAP_APP_KEY")
echo "[POI 강남역] HTTP $status"
if [[ "$status" == 200 ]]; then
  save_fixture "$TMP" "$ROOT/fixtures/tmap/pois_gangnam.json"
else
  jq -c . "$TMP"
fi

# 리버스 지오코딩 (현재 위치 → 이름, 2026-11-26 추가). 헬리오시티 근처 좌표
status=$(curl -sS -o "$TMP" -w "%{http_code}" -G "https://apis.openapi.sk.com/tmap/geo/reversegeocoding" \
  --data-urlencode "version=1" --data-urlencode "lat=37.4975" --data-urlencode "lon=127.1077" \
  --data-urlencode "coordType=WGS84GEO" --data-urlencode "addressType=A10" \
  -H "appKey: $TMAP_APP_KEY")
echo "[리버스 지오코딩 헬리오시티 근처] HTTP $status"
if [[ "$status" == 200 ]]; then
  jq -c '.addressInfo | {fullAddress, buildingName, roadName, buildingIndex, legalDong, bunji}' "$TMP"
  save_fixture "$TMP" "$ROOT/fixtures/tmap/reverse_helio.json"
else
  jq -c . "$TMP" 2>/dev/null || cat "$TMP"
fi
