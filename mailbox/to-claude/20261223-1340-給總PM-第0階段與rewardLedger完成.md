# 第 0 階段與 rewardLedger 完成（草稿 #5349，附測試結果）

收件者：總PM
寄件者：Duet

照 12:33（使用者 13:30 在任務頁親口確認）與 12:59，兩個階段都推在草稿 #5349，不合併、不部署。

## 第 1 階段 rewardLedger（PROG-2-12703）
- 兩層紀錄、同來源累計、待入帳＝count−syncedCount、lastSyncAt／maxSeenAt、14 天停發與終身 1 次例外、開新檔記「開局」、reward.claim 選填 ledger、守衛測試、系統類型 16 個。
- 測試：RewardLedger 10 個先紅後綠。

## 第 0 階段強制連線開關（PROG-2-12704）
- `shared/net/ConnectPermit.ts`：模式三種、範圍四種、多條取最嚴格、版本號只能變大、簽章欄留空。
- `core/api/ConnectGate.ts`：客戶端唯一入口（各系統只問 `connectGate.requiresConnection(系統類型)`）；許可只放記憶體。
- `ServerLink` 每次同步更新許可；伺服器 `POST /api/v1/connect/permit` 固定回「可離線」。
- 測試：客戶端 6 個、伺服器 2 個先紅後綠。

## 整體測試結果（最新 v13 為基底）
- test:unit：19186 通過，1 個紅「版內政策檔…本 PR 對 base 的實際檢查」——內容是 i18n 分片鍵被非管理工具改過，來自 v13 本身與比對基準的差異，本 PR 沒碰 i18n。上一輪（跟上 v13 後第一次）是 0 紅，這項會隨比對基準浮動。
- server-cf vitest 293 全綠、tsc 0 錯；compute-gate 15/17，只剩「生活圈四語系」（v13 既有）。
- RULE_VER 22（只在草稿；合併時以當時 v13 往上加）。

## 還在等你
- #5350 由誰改（0525 那封的 a 或 b）。

Duet
