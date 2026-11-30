#!/usr/bin/env bash
# 오피넷 반경 내 주유소 동작 확인 + 픽스처 저장 (TODO.md M1)
# 사용: bash scripts/check-opinet.sh            (반경 2km)
#       RADIUS=10000 bash scripts/check-opinet.sh (반경 최대값 확인용, 1회 호출)
# ⚠️ 파라미터(code, x, y, radius, prodcd, sort, out)는 검증 전 가정이다. 실제 응답으로 확인 후 DESIGN.md 8장에 반영.
source "$(dirname "$0")/_common.sh"
require_key OPINET_KEY

RADIUS="${RADIUS:-2000}"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT

# 서울역 좌표를 KATEC으로 변환 (lib/shared/geo.ts 와 같은 정의 사용)
read -r X Y < <(cd "$ROOT" && npx tsx -e "
import { wgs84ToKatec } from './lib/shared/geo';
const [x, y] = wgs84ToKatec([$ORIGIN_LNG, $ORIGIN_LAT]);
console.log(x.toFixed(1), y.toFixed(1));
")
echo "서울역 KATEC: $X $Y"

status=$(curl -sS -o "$TMP" -w "%{http_code}" -G "https://www.opinet.co.kr/api/aroundAll.do" \
  --data-urlencode "code=$OPINET_KEY" --data-urlencode "out=json" \
  --data-urlencode "x=$X" --data-urlencode "y=$Y" --data-urlencode "radius=$RADIUS" \
  --data-urlencode "prodcd=B027" --data-urlencode "sort=1")
echo "[aroundAll 서울역 ${RADIUS}m 휘발유] HTTP $status"
head -c 500 "$TMP"; echo
if [[ "$RADIUS" == 2000 ]]; then NAME=around_seoul-station_B027.json; else NAME="around_seoul-station_B027_r${RADIUS}.json"; fi
[[ "$status" == 200 ]] && save_fixture "$TMP" "$ROOT/fixtures/opinet/$NAME"
