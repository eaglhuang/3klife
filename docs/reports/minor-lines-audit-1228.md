# 未成年台詞稽核（1228）

範圍：只在 worktree `scratchpad/VM` 內作業；未 push、未 commit、未讀 origin／mailbox。

## 結論

- 五份資料檔與指引、晉升文案的現有字句，**沒有發現會讓未成年看到或聽到酒、賭、曖昧、婚嫁內容的違規**。
- 沒有刪改任何資料檔或程式碼；**沒有移除任何句子**，因此「逐行檢視被移除的句子」不適用。
- 新增一支測試 `tests/MinorLineAudit1228.test.ts`（5 項，全數通過），用來防止之後的改動讓標記句流到未成年。

## 年齡閘的現況（判定依據）

- `assets/scripts/core/systems/AdultGate.ts`：`isLineBlockedFor`（台詞出口，未滿 18 或年齡不明時擋標記句）、`isMarkedLine`（依 `assets/resources/data/minor-line-marks.json` 的樣式與逐句清單判定，涵蓋酒、醉、乾杯、敬酒、釀、賭相關樣式、婚嫁、情書）、`teaLineFor`（邀酒句改請茶）、`isNpcLineBlocked`（路人與店主）。
- `AdultGate.ts` 本身 import `minor-tea-lines.json`，`minor-line-marks.json` 也由它載入。
- 注意：`minor-line-marks.json` 的 `romance`（116 句）只對應「武將開口」的逐句清單，並非樣式比對；本次對五份資料檔的曖昧句以人工逐條檢視。

## 逐檔紀錄

### 1. minor-tea-lines.json（邀酒改請茶）
- 載入點：`assets/scripts/core/systems/AdultGate.ts:12-15`（`teaJson`，`TEA_LINES`／`NPC_SILENT`）；使用端 `assets/scripts/core/dialogue/DialogueSystem.ts:198`（`blocked: isNpcLineBlocked, substitute: teaLineFor`）。
- AdultGate：**套用**（路人與店主句走 `isNpcLineBlocked`，改寫走 `teaLineFor`）。
- 含酒字的句子（`lines` 的原句，約 150 句）：全部是「原句（會被擋）→ 改寫後的茶句」。判定：**已閘住**，改寫後不含酒字（既有 `tests/MinorTeaLines.test.ts` 會驗）。
- `silent` 內的酒話（例如 `silent[31]` 「帶一小壺回去路上喝吧」、`silent[35]` 簡體同句）：無改寫版本，由 `isNpcLineBlocked` 擋下，未成年不出聲。判定：**已閘住**。
- `silent[45]`（日文「次に来たら、とっておきの一壺を取っておくよ」）：位於 `silent` 名單，也在 `minor-line-marks.json` 的逐句標記集合內（以程式比對確認），未成年不出聲。判定：**已閘住**。

### 2. general-work-events-81.json（打工小事，81 則）
- 載入點：`assets/scripts/core/life/work/WorkEvents.ts:5`（`WORK_EVENTS_RAW`）；使用端 `GeneralWorkStory.ts:8,13`、`SeasonWorkReport.ts:31,59`、`assets/scripts/ui/life/cocos/LifeWorkZh.ts:51`。
- AdultGate：**這三個消費端沒有直接呼叫 `isLineBlockedFor`**。但工作本身有年齡閘：`assets/scripts/core/life/work/GeneralShift.ts:121-127`（`dutyOf`）對未成年把 `life-general-work.json` 的 `adultOnlyScenes`（`mkt_tavern`、`mkt_inn`、`mkt_gamble`）的工作改為 `minorJobId`（`copy`，書坊抄書）。事件只依 `shift` 給出的工作抽，因此未成年不會抽到酒樓、客棧、賭坊的事件。
- 含標記字的項目：
  - `items[9]`、`items[10]`、`items[11]`（工作「酒樓」，grade great／ok／flop）：標記字只出現在工作名「酒樓」與 `props`（酒壺、酒杯）。`props` 依 `WorkEvents.ts:3` 註解「目前沒有畫面接口，不讀」，不會顯示。文字（title、summary）本身不含酒字。判定：**已閘住（工作層級）**，未成年改做 `copy`。
- 其他 `茶館`、`戲班`、`茶香滿堂`、`喝水拖延十息`、`多喝溫水` 等字，對照標記樣式與 `minor-line-marks.json`，判定：**不適用**（茶與喝水不屬酒）。
- 賭博字（賭、骰、牌九）全檔無命中。`整疊竹簡骨牌`（`items[77]`）為竹簡，**不適用**。

### 3. life-theater-lines.json（短劇台詞，約 270 鍵）
- 載入點：`assets/scripts/ui/life/cocos/LifeStoryHost.ts:22`（`theaterLinesJson`），`theaterLine()` 於 `LifeStoryHost.ts:56-62`；演出選角 `LifeStoryHost.ts:927-929`（`theaterFree`，只留 `isAdultId(a.realId)` 的演員）、`theaterSpots` 於 `LifeStoryHost.ts:945-960`。
- AdultGate：**以演員閘住**。短劇只由成人演員上場，因此含酒字的台詞與標題不會在未成年身上播出。台詞本身沒有逐句 `isLineBlockedFor`（`LifeStoryHost.ts:1249-1250` 的逐句檢查只用於一般說話泡泡）。
- 含標記字的 key（30 項，全為成人專屬演員使用）：
  - `t04.beat2`（zh-TW／zh-CN／ja／en）：細針沾酒（醫療情節）。已閘住（成人演員）。
  - `t05.trigger`：酒館喝乾喉嚨。已閘住。
  - `t06.trigger`、`t06.title`、`t06.beat1`、`t06.allusion`：喝水、摔杯（`cup` 字樣）。已閘住。
  - `t08.trigger`、`t08.beat2`：酒館烤肉、酒壺威嚇。已閘住。
  - `t10.trigger`、`t10.end.fan`：結帳、猜枚押佩劍與酒壺。已閘住（`猜枚` 為酒令）。
  - `t24.end.fan`（日文 `飲`）：吞蓮子。判定：**不適用**（非酒，樣式誤判）。
  - `t29.title`、`t29.allusion`：「煮酒論英雄」是三國典故名，**已閘住**（成人演員）。
- 曖昧、婚嫁字：全檔人工檢視（zh-TW 全文）未發現曖昧或婚嫁句。`臉紅啥啊`、`緣分`、`嘿嘿，主公您坐這兒`、`咱倆` 等為同袍玩鬧語氣，判定：**不適用**。
- 賭博字：`t10.end.fan` 的猜枚押佩劍屬賭注情節，已閘住（成人演員）。

### 4. first-year-skip-lines.json（第一年略過名單）
- 載入點：`assets/scripts/core/systems/FirstYearLineSkip.ts:7`；判定入口 `AdultGate.ts:95`（`isFirstYearSkippedLine`）；`FirstYearText.ts`、`FirstMeetLobby.ts`、`LifeProtoScene.ts` 使用。
- 本檔是**略過名單**，不是播出內容。命中的酒字句（`sources.recruit-lines/first_meet_protagonist`、`farewell_short`、`dialogue/gift/tag_wine`、`tag_meat`、`tag_horse`）全部是「第一年新流程存檔略過」的句子，或是經 `GiftReactionService.ts:176`（`isLineBlockedFor`）逐句檢查的送禮台詞。
- 判定：**已閘住**（送禮台詞經 `isLineBlockedFor` 擋未成年；第一年名單另外略過）。`ja` 的 `馬に長く乗ると酔ってしまう`（馬會暈）屬 `wine-ja` 誤判，**不適用**。
- 日文 `marriage-zh` 命中 `ちょっと、あんたが死なない旅人ってやつ？なかなか丈夫そうね。`（「丈夫」為健壯之意），屬誤判，**不適用**。

### 5. academy-campus-events.json（學府校園事件，30 則）
- 載入點：`assets/scripts/core/systems/nurture/AcademyTrainingEngine.ts:114,332`（`campusEventsJson`，併入 `SCHOOL_EVENT_PARSED`）；`assets/scripts/ui/core/AcademyChronicleText.ts:26,150`。
- 本檔不屬於禁止改動的 Academy 四類檔（`AcademyMobile*`、`AcademyLessonTimeline`、`AcademySessionPage`、`AcademyWideSessionLayout`）；本次未改動任何 Academy 檔。
- 全檔以標記樣式與 KW 掃描：**0 命中**。人工檢視「情誼升溫」（`events[10]`）、「不計勝負相談甚歡」（`events[26]`）等句為同窗友誼，**不適用**。
- AdultGate 在本檔沒有直接使用（校園事件無酒、賭、曖昧內容，不需要）。`AcademyTrainingEngine.ts:1458` 另有釀酒事件的成年判定，保留不動。

### 6. 指引卡與晉升文案（i18n zh-TW，28 鍵）
- 範圍：`battle.guide.*`、`ui.officer.promotion.*`、`copy.tutorial.guide.body`、`ui.seasonNews.item.promotion`、`battle.deploy.how.promote`、`ui.academy.chronicle.*.luoyang_promote`／`ly_promote`。
- 逐鍵以標記樣式檢查：**0 命中**。`ui.officer.promotion.*` 為官職晉升，與酒、賭、婚嫁無關。`copy.tutorial.guide.body` 的「家族傳承」是劇情概念，**不適用**。
- 主翻譯檔未改動（依指示，只列鍵與建議）。本次無需建議改寫。

## 新增測試

`tests/MinorLineAudit1228.test.ts`（suite `MinorLineAudit1228`，5 項）：
1. 學府校園事件無標記句。
2. 指引卡與晉升文案（至少 20 鍵）無標記句。
3. 打工小事：凡命中標記字者，其工作必須落在 `adultOnlyScenes`（目前「酒樓」符合）。
4. 短劇：`LifeStoryHost.theaterFree` 必須以 `isAdultId(a.realId)` 過濾演員（原始碼檢查）。
5. 短劇含標記字的基準（至少一句）存在，避免資料改掉後測試失真。

驗證：
- `npx tsc -p tsconfig.test.json --noEmit` → rc=0。
- `timeout 280 bash ../run.sh MinorLineAudit1228.test` → 5 passed, 0 skipped。

## 未檢查的範圍

- 未逐一檢查四種非繁中語系（zh-CN、en、ja）的五份資料檔全文；只用標記樣式掃描，曖昧句的人工檢視只做了 zh-TW 與部分日文，英文與日文曖昧句未人工全數檢視。
- 未檢查 `life-theater-30.json`（短劇的角色與場景設定）的內容，只依程式碼確認演員閘。
- 未檢查指引卡與晉升文案在 zh-CN、en、ja 的翻譯鍵。
- 未實際在遊戲中執行畫面確認（只做靜態與單元測試）。
- 未跑完整測試套件（依指示，只跑本次新增測試）。
- `minor-line-marks.json` 的規則本身未重新審定。
