#!/usr/bin/env bash
# 部署後打 /healthz（PROG-2-11677）：HEALTHZ_URL 沒設時只提醒不失敗；設了就最多試 5 次，回應要含 "ok":true 與對應的 env。
set -euo pipefail
target="${1:?用法：healthz.sh <staging|production>}"
if [ -z "${HEALTHZ_URL:-}" ]; then
  echo "::notice::${target} 的 healthz 網址（repo 變數）尚未設定，略過健康檢查"
  exit 0
fi
url="${HEALTHZ_URL%/}/healthz"
for i in 1 2 3 4 5; do
  body="$(curl -fsS --max-time 10 "$url" || true)"
  if printf '%s' "$body" | grep -q '"ok":true' && printf '%s' "$body" | grep -q "\"env\":\"${target}\""; then
    echo "healthz 通過：$body"
    exit 0
  fi
  echo "第 ${i} 次健康檢查未通過，10 秒後重試"
  sleep 10
done
echo "::error::${target} 健康檢查失敗：$url"
exit 1
