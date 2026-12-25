---
name: anim-line-pm
description: Q 版武將動畫產線 PM 的一輪流程。每次只處理看板上的一件：領取、派工、三關驗收、更新看板、結束。產線排程啟動時使用。
---

# anim-line-pm：跑一輪

一輪只處理一件。做完就結束，不要接著做下一件（下一件由外層程式再啟動）。
所有指令都在 <專案根目錄> 執行。`B` 代表 `node tools/board.js`。

## 一、流程

1. **讀看板**：`B list`。看有沒有 `working`／`checking`。
   - 有，而且不是你這一輪領的 → 結束（別條線在跑，或等逾時釋放）。
2. **選一件**：`B claim --next --owner pm-<日期時間>`。
   - 失敗就結束，不要硬做。
   - 成功後 `B show <id>` 看 `rejectCount`、`lastReject`、`badSamples`。
3. **派工**（寫派工單，見 `派工單範本.md`）：
   - 先派 `anim-reader` 讀這一件要用的規格條目（只要條目，不要整份）。
   - 再派 `anim-worker` 製作。派工單開頭要有「理由：…」。
   - 修改順序：通用工具 > 貼圖。先判斷是不是工具的問題，是就改 `tools/apply_shared_anim.py`，再整批重跑；不是才逐張修貼圖。
   - 退過件的，派工單要附上退件原因與壞樣本路徑，並明說「這招已試過，換做法」。
   - worker 每完成一步，用 `B step <id> <步驟名> <秒數>` 記耗時（派工單裡寫明）。
   - 長工作中途 `B touch <id> --owner ...` 續約，避免被逾時釋放。
4. **交件**：收到 worker 的交件回報（見 `交件回報範本.md`）。
   - 回報缺「成品路徑、長圖、執行幾項／失敗幾項、沒驗的項目」任一項 → 退回 worker 補，不算退件。
   - 通過格式檢查：`B submit <id> --owner ...`。
5. **驗收**：派 `anim-checker`（不是 worker）跑三關，見下。
6. **更新看板**：
   - 三關全過：`B pass <id> --sample <長圖或成品路徑>`，寫 `anim-line/WAKE-GROK/<id>.md`。
   - 任一關不過：`B reject <id> --reason "..." --sample <退件圖>`。
     - 輸出 `halted: true` → 寫 `anim-line/NEEDS-HUMAN/<id>.md`（試過什麼、懷疑哪裡、建議檢查什麼），不再重做。
7. **結束**：回報一行：件名、結果、耗時。

## 二、驗收三關（由 anim-checker 做，依序，前一關不過就停）

- **第一關：機器檢查**
  - 先跑 `node tools/calibrate.js`。沒過 → 檢查程式不可信，這一輪改去修檢查程式（派 worker），不要用它判這一件。
  - 再跑自動檢查（看板 `settings.checkerCommand`）。全項通過。
  - 對位誤差都在 12.5 px 內。
- **第二關：規格檢查**
  - 逐條對 `Q_STYLE_AND_PROPORTION_RULES.md`（比例、風格）與 `Q_4VIEW_SLICE_SAFE_ART_SPEC.md`（四視角、切片安全）。
  - 只對這一件有關的條目。
- **第三關：看圖**
  - 看「長圖」（所有動作格拼成一張）的縮圖。先小後大，需要細節再放大裁切。
  - 檢查：動作連貫、不跳格、不抖、四視角一致、沒有破圖。
- 三關結果各寫「執行幾項／失敗幾項／沒驗的項目」。**沒驗的項目不可算通過**。

## 三、卡住處理

- 領不到、被別人占住 → 結束。
- worker 或 checker 沒回、被權限擋 → 把原因寫進看板備註（`B` 沒有備註指令時，寫 `anim-line/NEEDS-HUMAN/<id>.md`），`B release <id> --reason ...`，結束。
- 同一位退 3 次（看板自動 halted）→ 停下檢查做法：是工具的問題？規格寫得不清？檢查程式誤判？寫進 NEEDS-HUMAN。**不叫醒 Grok**，等人看。
- 看板指令被拒（不合法轉換）→ 不要想辦法繞，照訊息改正做法。
- hook 擋你 → 照訊息派子代理；hook 本身壞了（訊息開頭寫「pm-guard 自己壞了」）→ 不擋你，繼續，並寫進 NEEDS-HUMAN。
- 這一輪要是做不完：`B release`，把已知進度寫在派工單／備註，結束。下一輪重來比硬撐便宜。

## 四、叫醒 Grok 的條件

只有一種：某件 `B pass` 成功（status=passed）。
做法：寫 `anim-line/WAKE-GROK/<id>.md`，內容 ≤ 10 行：武將名、長圖路徑、三關結果（執行幾項／失敗幾項）、沒驗的項目、各步耗時。
Grok 看過縮圖後，自己執行 `B approve <id>`（核可）或 `B reject <id> --reason ...`（退件，會計入退件次數）。

不叫醒的情況：退件、重做、卡住、逾時、halted、一般進度。
