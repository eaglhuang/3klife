#!/usr/bin/env bash
# 外層小程式：看板有待做才啟動 claude 一次，每次只處理一件，做完就結束。
# 用法：./run-once.sh [專案根目錄]        （沒給就用環境變數 PROJECT_ROOT，再沒有就用目前目錄）
# 排程：用 cron 或 systemd timer 每 10～15 分鐘叫一次；沒待做時這支程式秒結束，不花額度。
# 環境變數（都有預設值）：
#   MAX_MINUTES=40        單次最長分鐘數，超過就強制結束
#   MAX_RUNS_PER_DAY=6    每日啟動次數上限
#   MAX_BUDGET_USD=       有填就加 --max-budget-usd（單次花費上限）
#   CLAUDE_BIN=claude     claude 執行檔
#   CLAUDE_ARGS=          簡單額外參數（不可含空格、引號、星號的值）；權限請寫在 .claude/settings.json
# 結束碼：0 正常（含沒事做）；2 環境不對；3 已被停止（有 STOPPED 檔）；4 連續沒進展，剛被停止
# 關掉：建立 <根目錄>/anim-line/STOPPED（內容寫原因），或停掉排程。恢復：刪掉 STOPPED。
set -u

ROOT="${1:-${PROJECT_ROOT:-$(pwd)}}"
cd "$ROOT" || { echo "進不了專案根目錄：$ROOT" >&2; exit 2; }
LINE="$ROOT/anim-line"
MAX_MINUTES="${MAX_MINUTES:-40}"
MAX_RUNS_PER_DAY="${MAX_RUNS_PER_DAY:-6}"
MAX_NO_PROGRESS=2
CLAUDE_BIN="${CLAUDE_BIN:-claude}"
CLAUDE_ARGS="${CLAUDE_ARGS:-}"
# 給 claude 的話只有一句，規則都在 CLAUDE.md 與 skill 裡，不要在這裡加長說明（省額度）。
PROMPT='用 anim-line-pm skill 跑一輪：只處理看板上的一件，做完就結束。'

mkdir -p "$LINE/runs" || exit 2
log() { echo "[$(date '+%F %T')] $*" >> "$LINE/run-once.log"; }

# 1. 被停止了就不跑
if [ -f "$LINE/STOPPED" ]; then
  echo "已停止：$(head -c 300 "$LINE/STOPPED")（修好後刪掉 $LINE/STOPPED 才會再跑）" >&2
  exit 3
fi

# 2. 同時只跑一個（mkdir 是原子的；pid 檔用來判斷鎖是不是死程序留下的）
LOCK="$LINE/.run.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  oldpid="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$oldpid" ] && kill -0 "$oldpid" 2>/dev/null; then
    exit 0   # 已經有一個在跑
  fi
  rm -rf "$LOCK"
  mkdir "$LOCK" 2>/dev/null || exit 0
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"' EXIT

# 3. 環境檢查
command -v node >/dev/null 2>&1 || { echo "找不到 node" >&2; exit 2; }
command -v timeout >/dev/null 2>&1 || { echo "找不到 timeout（Linux 的 coreutils 內建）" >&2; exit 2; }
[ -f "$ROOT/tools/board.js" ] || { echo "找不到 tools/board.js" >&2; exit 2; }
export BOARD_FILE="$LINE/board.json"
BOARD() { node "$ROOT/tools/board.js" "$@"; }

# 4. 先放掉逾時的件，再看有沒有待做；沒有就直接結束（不啟動 claude）
BOARD release-stale >/dev/null 2>&1 || true
if ! BOARD has-todo >/dev/null 2>&1; then
  exit 0
fi
command -v "$CLAUDE_BIN" >/dev/null 2>&1 || { echo "找不到 $CLAUDE_BIN" >&2; exit 2; }

# 5. 每日次數上限
TODAY="$(date +%F)"
COUNT_FILE="$LINE/runs/count-$TODAY"
COUNT="$(cat "$COUNT_FILE" 2>/dev/null || echo 0)"
if [ "$COUNT" -ge "$MAX_RUNS_PER_DAY" ]; then
  log "今天已啟動 $COUNT 次，達上限 $MAX_RUNS_PER_DAY，略過"
  exit 0
fi
echo $((COUNT + 1)) > "$COUNT_FILE"
find "$LINE/runs" -type f -mtime +14 -delete 2>/dev/null || true

# 6. 啟動一次（有最長時間；逾時先 TERM，30 秒後 KILL）
BEFORE="$(BOARD fingerprint 2>/dev/null || echo none)"
RUNLOG="$LINE/runs/$(date +%Y%m%d-%H%M%S).log"
BUDGET=""
[ -n "${MAX_BUDGET_USD:-}" ] && BUDGET="--max-budget-usd $MAX_BUDGET_USD"
log "啟動第 $((COUNT + 1)) 次，上限 ${MAX_MINUTES} 分鐘"
# shellcheck disable=SC2086  # CLAUDE_ARGS 與 BUDGET 需要拆字
timeout --kill-after=30 "${MAX_MINUTES}m" "$CLAUDE_BIN" -p "$PROMPT" --no-session-persistence $BUDGET $CLAUDE_ARGS > "$RUNLOG" 2>&1
RC=$?
[ "$RC" -eq 124 ] && log "逾時被強制結束（${MAX_MINUTES} 分鐘）；看板上的件會在 claimTimeoutMin 後自動釋放"
log "結束，結束碼 $RC，記錄 $RUNLOG"

# 7. 有沒有進展：看板指紋（狀態、退件數、步驟數）沒變就算沒進展
AFTER="$(BOARD fingerprint 2>/dev/null || echo none)"
NP_FILE="$LINE/runs/no-progress"
if [ "$BEFORE" = "$AFTER" ]; then
  NP="$(( $(cat "$NP_FILE" 2>/dev/null || echo 0) + 1 ))"
  echo "$NP" > "$NP_FILE"
  if [ "$NP" -ge "$MAX_NO_PROGRESS" ]; then
    {
      echo "連續 $NP 次沒進展，自動停止（$(date '+%F %T')）"
      echo "最後一次結束碼：$RC；記錄：$RUNLOG"
      echo "先看記錄找原因（權限被擋？看板件卡住？claude 沒登入？），修好後刪掉本檔。"
    } > "$LINE/STOPPED"
    log "連續 $NP 次沒進展，已寫 STOPPED"
    exit 4
  fi
else
  echo 0 > "$NP_FILE"
fi
exit 0
