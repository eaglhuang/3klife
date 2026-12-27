# 傅肜併傅彤補丁（底 1434115db4）

`docs/patches/fu-merge-v66.patch`。**總開關 `FU_MERGE_ENABLED` 預設關**，套上後行為不變。不升版號、不加欄位。

## 做了什麼（`core/storage/FuMergeMigration.ts`）
- 讀檔時轉換；雲端衝突蓋下來的檔不走讀檔驗證，`CloudSaveSync` 補呼叫一次。
- 只改明列的根欄位裡「整個字串等於舊 id」或 `|`、`#`、`__` 分段等於舊 id 的地方；`tally-death-…`、`mentor-…`、`child-…` 這類物件自己的代號不改。
- 只有傅肜：改成傅彤，培育成長量保留，天生戰法換傅彤的、原兩招收進已學；兵器跟 id 走。
- 兩個都有：留一筆傅彤；數字取高（碎片、庫存、銀錢、欠餉相加）、陣列聯集、戰法一個不少；同裝備欄衝突時傅肜那件卸回倉庫不刪；不另補償。

## 三項查明的結果
- 虎符：`tallyCards[].templateId／sourceGeneralUid`、`inventoryRecords`、`tallyHoldings` 改指向，兩張都留。
- 血緣：`fatherId／motherId／parentIds`、`bloodlineId` 改指向；虛擬祖先與子嗣代號不改。
- 教官卡：放在**存檔快照之外**的 `mentor_cards`，這版沒處理。

## 開啟前還缺（清空前不可開）
1. 主公事蹟（`lordDeeds／lordSum／lordDict`）與人物小傳欄位：索引編碼加校驗，要解碼重編。
2. 快照外：`mentor_cards`、`spirit_cards`、`generals_archive_l5`、`compact_ancestors`、`pending_delete_queue`、`generals_active(_ids)`。
3. 累加類除上列四根外用「取較高」（例如戰績次數若放在別欄會少算），開啟前要拿真實雙持存檔核對一次。
4. 資料檔與台詞裡的傅肜（名冊、抽卡池）仍在：開關打開後還抽得到，要另外下架。

## 需要總 PM 做的
全測多一個紅：`check-api-bypass` 的 `skill-write` 指到 `core/storage/FuMergeMigration.ts`（搬移舊檔時寫 `learnedTactics`，不是玩法改值）。守門名單我沒改；要套用請把該檔加進基準檔 exemptions。

## 驗證
`tests/FuMergeMigration.test.ts` 4 過；tsc 0；全測 23809 過、6 紅（缺圖 5＋上述 1）。沒用真實舊存檔驗過。
