# Q 版武將動畫產線 PM 範本

給 Grok 在 Linux 主機的 Claude Code 上用。目標：額度少，所以讓 Claude 的 PM 管整條產線，只有成品達標才叫醒 Grok 看縮圖。

已議定的做法：只留 1 條線；看板有待做才啟動；一位武將從頭做到過關並量每步耗時；退件圖收成壞樣本；修改順序「通用工具 > 貼圖」；同一位退 3 次就停下檢查做法；對位容差 12.5 px。

## 一、長時間運作：互動長駐，還是 headless？

建議：**外層小程式讀看板，有待做才啟動一次 `claude -p`，每次只處理一件，做完就結束。看板是記憶，不靠對話記憶。**（就是 `run-once.sh`。）

| | 外層小程式＋headless（建議） | 互動長駐 |
|---|---|---|
| 沒事做時 | 零花費，看板檢查是純 node | 對話開著，每次回來都重讀上下文 |
| 上下文 | 每輪全新，不會越滾越大 | 越用越大，越貴、越容易忘 |
| 當掉 | 下一輪自動接（看板有逾時釋放） | 要人去重開 |
| 防呆 | 時間、次數、無進展都有硬上限 | 要靠對話自己守規矩 |
| 缺點 | 每輪要重讀 CLAUDE.md 和 skill（所以要寫短） | 沒有 |
| 缺點 | 中途不能隨時插話；權限提示不能互動回答 | 可以插話 |

headless 的限制：不能問你問題，所以權限要事先決定（見第六節）。被擋住時 PM 會寫進看板備註並結束，不會卡著等。

## 二、檔案放哪（<專案根目錄> 就是產線的 git 專案）

```
<專案根目錄>/
  CLAUDE.md                          <- 本包的 CLAUDE.md（已有就把內容併進去）
  派工單範本.md  交件回報範本.md      <- 放根目錄或 docs/
  run-once.sh                        <- 放根目錄，chmod +x
  tools/board.js  tools/calibrate.js <- 放進你的 tools/（和 apply_shared_anim.py 同一層）
  anim-line/board.json               <- 由 board.example.json 複製改名
  .claude/skills/anim-line-pm/SKILL.md
  .claude/agents/anim-reader.md  anim-worker.md  anim-checker.md
  .claude/hooks/pm-guard.js
  .claude/settings.json              <- 把 settings.hooks.example.json 的 hooks 併進來
```

`anim-line/` 底下之後會自動長出：`runs/`（每次執行記錄）、`STOPPED`、`NEEDS-HUMAN/`、`WAKE-GROK/`、`pm-guard-log.jsonl`、`run-once.log`。建議把它們加進 `.gitignore`（`board.json` 要不要進 git 由你決定）。

## 三、安裝步驟

1. 需要：Linux、bash、node（18 以上）、coreutils 的 `timeout`、已登入的 `claude`。
2. 照上面的位置複製檔案。`chmod +x run-once.sh`。
3. `cp board.example.json anim-line/board.json`，然後填第五節的欄位。
4. 合併 hooks：把 `settings.hooks.example.json` 的 `hooks` 併進 `.claude/settings.json`（已有 hooks 就併進同一個 `PreToolUse` 陣列）。
5. 用 `node tools/board.js add <id> --name <武將名>` 一位一位加入待做。
6. 先跑第四節的測試，再試跑。
7. 排程（cron 範例，每 15 分鐘叫一次，沒待做時秒結束）：
   `*/15 * * * * PATH=<claude 與 node 所在資料夾>:/usr/bin:/bin; cd <專案根目錄> && ./run-once.sh >/dev/null 2>&1`

## 四、怎麼試跑

```bash
# 1. 測試（不花額度）
node test/run-all.js
# 2. 看板指令
node tools/board.js list
node tools/board.js has-todo; echo $?     # 0 = 會啟動，1 = 不啟動
# 3. 手動跑一輪（會花額度；先用小額度上限）
MAX_BUDGET_USD=1 MAX_MINUTES=20 ./run-once.sh
# 4. 看結果
cat anim-line/run-once.log; ls anim-line/runs/ anim-line/WAKE-GROK/
```

第一次建議只放 1 位武將，確認一輪走得通再放多位。

## 五、哪些欄位要 Grok 自己填

- `anim-line/board.json`：
  - `settings.checkerCommand`：你的自動檢查指令，必須含 `{file}`，結束碼 0 = 判過。現在是 `<TODO>` 佔位。
  - `items`：武將清單（id、name）。
  - `settings.alignTolerancePx` 預設 12.5，其他 `claimTimeoutMin`（45）、`maxRejects`（3）按需調整。
- `CLAUDE.md`：「產線檔案」那段，確認檔名與路徑都對。
- `派工單範本.md`：「遵守」那一行（你們自己的省資源規則，沒有就刪）。
- `agents/*.md`：`model:` 欄位。預設 reader／checker 用 `haiku`，worker 用 `sonnet`；`anim-checker` 要看圖，若判斷力不夠可改，改了要同步 `hooks/pm-guard.js` 的 `cheapAgentTypes`。
- `run-once.sh`：環境變數 `MAX_MINUTES`（預設 40）、`MAX_RUNS_PER_DAY`（預設 6）、`MAX_BUDGET_USD`（沒設就不限）。
- 可選：`anim-line/pm-guard.config.json`，覆蓋 hook 的 `protectedExt`、`protectedCode`、`cheapAgentTypes`。
- 「叫醒 Grok」的方式：PM 只會寫 `anim-line/WAKE-GROK/<id>.md`。誰來通知你（信件、訊息、你自己看）由你接，範本不猜。

## 六、權限：由 Grok 的使用者自己決定

本包**沒有**放寬任何權限，也沒用 `--dangerously-skip-permissions`。headless 不能回答權限提示，所以請你自己決定一組合適的規則，做法：

- 在 `.claude/settings.json` 的 `permissions.allow` 寫明允許的指令（例如 `node tools/board.js *`、你的檢查指令）。
- 權限規則請一律寫在 `.claude/settings.json`。`CLAUDE_ARGS` 只能放沒有空格、引號、星號的簡單參數（例如 `--model haiku`），因為它會被 bash 直接用空格拆開。

權限不夠時，一輪會沒進展；連續 2 次沒進展就自動停（見下），你會在 `anim-line/STOPPED` 看到原因。

## 七、怎麼關掉

| 想關什麼 | 做法 |
|---|---|
| 整條產線暫停 | `echo "原因" > anim-line/STOPPED`（刪掉就恢復） |
| 永久停 | 拿掉 cron／timer |
| 只關 hook | 環境變數 `PM_GUARD_OFF=1`，或建立空檔案 `anim-line/PM_GUARD_OFF` |
| 某位武將不做 | 不要放進看板；或 `node tools/board.js release <id> --reason ...` 之後不要再 add |

## 八、運作方式摘要

- `run-once.sh`：同時只跑一個（mkdir 鎖＋pid）；先放掉逾時的件；看板沒待做就結束；每日上限；`timeout` 限時；看板指紋（狀態、退件數、步驟數）前後沒變就算沒進展，**連續 2 次沒進展就寫 `STOPPED` 並停**，原因寫在裡面。
- `tools/board.js`：狀態只能走合法路線 `todo → working → checking → passed → done`；退件回 `todo`；第 3 次退件變 `halted`（要人用 `reset --reason` 解開）。領取用原子建檔鎖，同時搶只會有一個成功；有一件在做時不能領第二件。
- `tools/calibrate.js`：檢查程式校準。看板收了退件圖（壞樣本）和過關圖（好樣本），校準時要求壞樣本全判不過、好樣本全判過；有誤判就代表檢查程式不可信，要先修它。
- `hooks/pm-guard.js`：只管主對話（PM）。不准直接改圖檔、產線程式、看板 JSON；不准直接跑產線程式或圖片處理指令；派貴模型沒寫「理由：…」就擋。子代理不受限。hook 自己壞掉時回 exit 1（非阻擋），PM 不會被鎖死，使用者會看到錯誤訊息。**這是防呆，不是安全邊界**：Bash 的檢查是關鍵字比對，繞得過去。
- 三個子代理：`anim-reader`（唯讀）、`anim-worker`（製作）、`anim-checker`（驗收）。做的人和驗的人分開。

## 九、測試

測試請在「解開的範本資料夾」裡跑（它假設 `tools/`、`hooks/` 與 `test/` 同層），不是在安裝後的專案裡跑。`node test/run-all.js`。涵蓋：看板（含 10 個程序搶同一件、不合法轉換、退件、逾時、鎖檔過期、校準）、pm-guard（該擋的擋、該放的放、壞輸入）、run-once.sh（沒待做不啟動、每日上限、無進展停止、單一執行）。run-once 測試需要 bash 與 timeout，沒有時會略過。

## 十、已知限制

- Bash 檢查是啟發式，故意寫成會漏放而不是錯擋，避免把 PM 鎖死。
- `claude` 的參數與 hook 格式以安裝版本為準；升級後請重跑 `claude --help` 對照 `run-once.sh`。
- 看板鎖是檔案鎖，不要把 `anim-line/` 放在不支援原子建檔的網路磁碟（如部分 NFS 設定）。

## 九、還沒驗過的地方

- 35 項測試只在 Windows（node 24、Git Bash）跑過，**Linux 還沒跑過**。請先跑 `node test/run-all.js`，全過才接排程。
- 啟動流程是用假的 claude 測的，還沒用真的 claude 跑過一輪。第一次請在旁邊看著跑。
- cron 的 PATH 很短，常常找不到 `claude` 或 `node`，請照第三節填好路徑。
