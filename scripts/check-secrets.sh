#!/usr/bin/env bash
# 키 노출 검사: .env.local 의 비밀 키 값이 git(추적 파일·기록)이나 빌드 결과물(.next)에 들어갔는지 찾는다.
# 키 값은 출력하지 않는다. 사용: npm run build && bash scripts/check-secrets.sh
# pipefail 을 쓰지 않는다: grep 이 일찍 끝나 앞 명령이 SIGPIPE 로 죽어도 결과를 잃지 않게, 개수를 세어 판단한다
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
ENV_FILE="${ENV_FILE:-.env.local}"
[[ -f "$ENV_FILE" ]] || { echo "$ENV_FILE 가 없어 검사할 키가 없습니다."; exit 0; }

# dotenv 처럼 앞뒤 공백과 감싼 따옴표('…' 또는 "…")를 벗긴 실제 값
val() {
  local raw
  raw="$(grep -E "^[[:space:]]*(export[[:space:]]+)?$1=" "$ENV_FILE" | head -1 | cut -d= -f2-)"
  raw="${raw#"${raw%%[![:space:]]*}"}"
  raw="${raw%"${raw##*[![:space:]]}"}"
  if [[ ${#raw} -ge 2 && ( ( "${raw:0:1}" == "'" && "${raw: -1}" == "'" ) || ( "${raw:0:1}" == '"' && "${raw: -1}" == '"' ) ) ]]; then
    raw="${raw:1:${#raw}-2}"
  fi
  printf '%s' "$raw"
}
count() { grep -cF -- "$1" || true; }
PUBLIC_ID="$(val NEXT_PUBLIC_NAVER_MAP_CLIENT_ID)"
fail=0
for key in NAVER_MAPS_KEY TMAP_APP_KEY OPINET_KEY ITS_API_KEY NAVER_MAPS_KEY_ID; do
  v="$(val "$key")"
  [[ -z "$v" ]] && continue
  hits=()
  (( $(git ls-files -z | xargs -0 grep -lF -- "$v" 2>/dev/null | count "") > 0 )) && hits+=("추적 파일")
  (( $(git log --all -p 2>/dev/null | count "$v") > 0 )) && hits+=("git 기록")
  if [[ -d .next ]]; then
    if [[ "$key" == NAVER_MAPS_KEY_ID && "$v" == "$PUBLIC_ID" ]]; then
      # 지도 JS 클라이언트 ID 는 브라우저에 공개되는 값(도메인 제한)이라 클라이언트 번들에 있는 게 정상
      :
    else
      (( $(grep -rlF -- "$v" .next 2>/dev/null | count "") > 0 )) && hits+=("빌드 결과물(.next)")
    fi
  fi
  if ((${#hits[@]})); then
    echo "✗ $key 노출: ${hits[*]}"
    fail=1
  else
    echo "✓ $key"
  fi
done
exit $fail
