# 限定池保底補丁獨立覆核（dc-22，1230）

底版：e8516fd40 的補丁不能套在 fe7aeec738（其報告所稱的 r2 前置補丁不在任何提交內）；改用 4bd60cc701（三個檔的前像 blob 完全吻合），`--3way` 乾淨套用，未 commit。worktree：`scratchpad/pity`。量測：`tools_node/cloud-sim/gacha-pity-local.ts`（走 LocalGachaService 與 limitedHardPityEnabled；理論 p/(1-(1-p)^50)，p 讀排程檔 0.03；只跳過 SyncManager 紀錄寫入，抽卡數學不讀它）。
(1) 10 萬抽：關（預覽 limitedPity=0）3.028%，95% CI 2.92–3.13%，理論 3.00%；開（公開版）3.871%，CI 3.75–3.99%，理論 3.8366%。兩者理論都落在區間內。
(2) 開：最長連續未出 49 抽；距上次 SSR 第 50 抽仍未出 0 次；固定亂數（永擲 R）SSR 只出在第 50、100、150 抽。
(3) 十連第 46–55 抽：SSR 落在十連第 5 格（第 50 抽），之後計數 pullCount 55、lastSsr 50。
(4) 舊存檔計數 60 或 89：下一抽皆為 SSR；關閉時 60 抽的下一抽為 R。
(5) 正式流程：LobbyScene.ts:1228（start）呼叫 _loadLimitedPoolSchedule；LobbyScene.ts:3592 呼叫 setLimitedHardPity(limitedHardPityEnabled(PREVIEW, location.search))，公開版 PREVIEW=false 即為開。沒有其他呼叫點。
(6) 詳情頁走 LocalGachaApi.listPools → GachaApiTexts.gachaApiView（單機無獎池 view，走舊路徑）。機率列為排程 rates 拆 UP／一般：「UP 2.1%」「SSR 0.9%」「SR 10%」「R 87%」，畫面不出現 3.84%。十連鈕下「第 50 抽必出 SSR」（tenNoteOf，pity.max=50）。進度條是天命值：「👑 天命值 X / 200：再抽 N 次可兌換限定 SSR（與小保底分開算）」，X 為 pullCount%200。不是 POOL_LIMITED（軟50硬90）。以程式碼推得，未實機截圖。
問題：補丁的 tests/LimitedHardPity.test.ts 匯入 ./CostCrashRig 與 withFreshSingletons，此底版兩者皆不存在，測試載入會失敗（未執行）。
