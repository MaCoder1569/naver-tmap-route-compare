#!/usr/bin/env bash
# 키 노출 검사: .env.local 의 비밀 키 값이 git(추적 파일·기록)이나 빌드 결과물(.next)에 들어갔는지 찾는다.
# 키 값은 출력하지 않는다. 사용: npm run build && bash scripts/check-secrets.sh
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
ENV_FILE="${ENV_FILE:-.env.local}"
[[ -f "$ENV_FILE" ]] || { echo "$ENV_FILE 가 없어 검사할 키가 없습니다."; exit 0; }

val() { grep -E "^$1=" "$ENV_FILE" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
PUBLIC_ID="$(val NEXT_PUBLIC_NAVER_MAP_CLIENT_ID)"
fail=0
for key in NAVER_MAPS_KEY TMAP_APP_KEY OPINET_KEY NAVER_MAPS_KEY_ID; do
  v="$(val "$key")"
  [[ -z "$v" ]] && continue
  hits=()
  git ls-files -z | xargs -0 grep -lF -- "$v" 2>/dev/null | grep -q . && hits+=("추적 파일")
  git log --all -p 2>/dev/null | grep -qF -- "$v" && hits+=("git 기록")
  if [[ -d .next ]]; then
    if [[ "$key" == NAVER_MAPS_KEY_ID && "$v" == "$PUBLIC_ID" ]]; then
      # 지도 JS 클라이언트 ID 는 브라우저에 공개되는 값(도메인 제한)이라 클라이언트 번들에 있는 게 정상
      :
    else
      grep -rlF -- "$v" .next 2>/dev/null | grep -q . && hits+=("빌드 결과물(.next)")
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
