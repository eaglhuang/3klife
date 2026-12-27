# 第一年初見新句接線（骨架，預設不生效）

分支 cloud/stack-1229-a（worktree: /tmp/claude-0/s/630551815126/scratchpad/wt-meet）

## 開關
- 檔：assets/resources/data/first-year-flow.json，布林 `firstYearMeetLines`，預設 `false`。
- 型別：assets/scripts/core/systems/FirstYearFlow.ts:14（可選欄位）。
- 打開：把該布林改成 `true`（或 `configureFirstYearFlow({ firstYearMeetLines: true })`）。關著＝四個出口都走舊路徑。
- 讀取函式：assets/scripts/core/dialogue/FirstYearMeetLines.ts:25 `isFirstYearMeetLinesOn()`。

## 新純邏輯（不依賴 cc）
- assets/scripts/core/dialogue/FirstYearMeetLines.ts
  - `youthMeetLineText`（:53）：六少年，取 `.1`／`.2` 隨機擇一，另一句當備援。
  - `firstYearOnlyMeetLineText`（:68）：14 位，僅第一年新流程 + 原句取不到 + 名單內 + 有譯文。
  - `meetLookupFrom`（:38）：譯文查詢，鍵名原樣或空白一律當沒有譯文。
  - 取到的句子都經 `isLineBlockedFor`（未成年 gate）。

## 掛點（改動行）
1. 六少年大街相遇：assets/scripts/ui/coreux/FirstYearMeetPage.ts:37（`line:` 先試 youthMeetLineText，再退回原 pick，再退回通用句）。
2. 大廳／一般初見（共用）：assets/scripts/core/dialogue/FirstMeetLobby.ts:49（新增 `deps.lookup`，`pick` 為 null 時才試 firstYearOnlyMeetLineText）。
   - 呼叫端傳 lookup：assets/scripts/ui/scenes/LobbyScene.ts:7056 與 :11743。
3. 生活層初見：assets/scripts/ui/life/cocos/LifeProtoScene.ts:6250（meetFirstTimeGeneral，同上邏輯）。

## 鍵清單（主翻譯檔未加；沒有譯文就走退路）
- 六少年（zhao-yun huang-yue-ying guo-jia cai-yan lu-su sun-shang-xiang）：
  - story.first_year_meet.line.<武將id>.1
  - story.first_year_meet.line.<武將id>.2
- 14 位（ahui-nan fei-shi fu-shou guan-xing liu-yan lu-ling-qi luo-xian ma-liang peng-yang xu-shu xun-yu yu-fan zhang-bao-enemy zhang-xian）：
  - story.first_year_meet.first_year.<武將id>

## 退路
- 旗標開、沒有鍵：六少年退回原 pick，再退回 `story.first_year_meet.fallback`（主翻譯檔已有）。
- 14 位：沒有鍵就回 null，呼叫端顯示通用句（或不顯示），不會出現鍵名或空白。

## 注意
- 14 位的「原句全略過」以「pick 為 null」近似（RecruitLineSource 介面不回報過濾細節）。
- 未加入 tsconfig.test.json 的 cc UI 檔（FirstYearMeetPage、LobbyScene、LifeProtoScene）沒被 tsc 檢查，只做了人工檢視。

## 測試
- tests/FirstYearMeetLines.test.ts：12 項全過（旗標關／開且有鍵／開但沒譯文／條件判斷／接線掃描）。
- 相關套件：FirstYearMeet、FirstMeetLobby、FirstYearLineSkip、FirstYearFinalText、MinorLines、LoopLineSkip 全過。
- `timeout 600 npx tsc -p tsconfig.test.json --noEmit`：0 錯。
- 注意：run.sh 的參數是測試檔名（tests/<名>.test.ts），沒有 tests/FirstYear.test.ts，所以改跑 FirstYearMeetLines 等具體名稱。
