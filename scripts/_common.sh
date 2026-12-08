#!/usr/bin/env bash
# 공통: .env.local 읽기, 픽스처 저장 위치, 키 노출 검사
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
if [[ -f "$ROOT/.env.local" ]]; then
  set -a; . "$ROOT/.env.local"; set +a
fi

require_key() {
  local name="$1"
  if [[ -z "${!name:-}" ]]; then
    echo "환경 변수 $name 이 비어 있습니다. .env.local 에 넣어주세요." >&2
    exit 1
  fi
}

# 서울역 → 강남역 (DESIGN.md 9장 검증 경로)
ORIGIN_LNG=126.9707; ORIGIN_LAT=37.5547
DEST_LNG=127.0276;   DEST_LAT=37.4979

# 응답을 픽스처로 저장한다. 응답 본문만 저장하고(헤더 제외), 키 값이 들어 있으면 저장하지 않는다.
save_fixture() {
  local src="$1" dest="$2"
  local key
  for key in NAVER_MAPS_KEY_ID NAVER_MAPS_KEY TMAP_APP_KEY OPINET_KEY ITS_API_KEY; do
    if [[ -n "${!key:-}" ]] && grep -qF "${!key}" "$src"; then
      echo "응답에 $key 값이 들어 있어 저장하지 않았습니다: $dest" >&2
      return 1
    fi
  done
  mkdir -p "$(dirname "$dest")"
  # JSON 검증이 끝난 뒤에만 기존 픽스처를 바꾼다 (실패 시 기존 파일 유지)
  local tmp="$dest.tmp"
  if ! jq . "$src" > "$tmp"; then
    rm -f "$tmp"
    echo "응답이 JSON이 아니어서 저장하지 않았습니다: ${dest#$ROOT/}" >&2
    return 1
  fi
  mv "$tmp" "$dest"
  echo "저장: ${dest#$ROOT/}"
}
