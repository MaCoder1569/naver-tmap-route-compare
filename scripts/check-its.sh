#!/usr/bin/env bash
# 국가교통정보센터(ITS) CCTV 동작 확인 + 픽스처 저장 (경로 CCTV, 2026-12-08)
# 사용: bash scripts/check-its.sh            (고속도로 ex)
#       TYPE=its bash scripts/check-its.sh   (국도)
# ⚠️ 파라미터(apiKey, type, cctvType, minX~maxY, getType)와 응답 필드는 공개 문서 기준 가정이다.
#    결과를 보고 lib/shared/config.ts 의 CCTV_SEARCH·ENDPOINTS.itsCctv 와 normalizeItsCctv 를 맞춘 뒤 verified 를 true 로.
source "$(dirname "$0")/_common.sh"
require_key ITS_API_KEY

TYPE="${TYPE:-ex}"
CCTV_TYPE="${CCTV_TYPE:-4}"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT

# 경부고속도로 서울~수원 구간을 덮는 상자 (고속도로 CCTV 가 확실히 있는 곳)
status=$(curl -sS -o "$TMP" -w "%{http_code}" -G "https://openapi.its.go.kr:9443/cctvInfo" \
  --data-urlencode "apiKey=$ITS_API_KEY" --data-urlencode "type=$TYPE" --data-urlencode "cctvType=$CCTV_TYPE" \
  --data-urlencode "minX=127.00" --data-urlencode "maxX=127.15" \
  --data-urlencode "minY=37.30" --data-urlencode "maxY=37.50" \
  --data-urlencode "getType=json")
echo "[cctvInfo type=$TYPE cctvType=$CCTV_TYPE] HTTP $status"
head -c 800 "$TMP"; echo
[[ "$status" == 200 ]] && save_fixture "$TMP" "$ROOT/fixtures/its/cctv_gyeongbu_${TYPE}_t${CCTV_TYPE}.json"
