# dc-54 大廳「按了沒反應／去錯地方」盤點

基底 2ab60bbe1d（工作樹 wt-54）。修補檔：../patch/dc-54-dead-buttons.patch。沒有新增文字鍵，沒有 i18n 申請檔。

## 清單（入口｜去處｜結果）

| 入口 | 去處 | 結果 |
|---|---|---|
| 導流卡：官職晉升「立即前往」 | _runCityHubAction(資料表 lobbyAction) | 正常（資料中的值都有分支） |
| 導流卡：晉升／媒人「！」掛在孩童頭上 | 點了只回孩童閒聊，沒有按鈕 | 已修（只掛大人；沒大人就不掛） |
| 導流卡：少年來訪「去學府」 | _openAcademyFlow | 正常（第二年春天六少年 16 歲，實跑確認） |
| 按學府但沒有可入學者 | 只排卡，畫面上只多一個武將「！」 | 已修（當下 toast 說原因，卡照排） |
| 學府卡「回府陪孩子」 | 祠堂 | 正常 |
| 學府卡「找媒人」 | 只又排一張媒人卡；開不了時成年家門無提示 | 已修（直接開媒人窗；開不了說原因） |
| 媒人卡「立即相看」／湊銀兩 | 媒人窗／任務牆 | 正常（彈窗未動） |
| 閒置提案、毛遂自薦泡泡 | answerIdleProposal／openVolunteerTask | 正常；孩童的自薦「！」已修（不掛） |
| 城池選單 27 個 action | _runCityHubAction 對照表 | 全部有分支；dojoOverview 旗標為開 |
| battle／floodBattle／rival／outing／generalList | 編制、開戰、外交、出巡、名冊 | 正常（擋下時有提示） |
| mercenary／bonding／jobChange／domestic／nurture／shrine／academy／supportCard | 各頁 | 正常（未掛好會說原因） |
| honorWall（城池選單、更多） | 榮譽牆 | 已修（未掛好原本無聲） |
| spiritCodex／prison／itemBag／warehouse／governorHall／recruitHall／hallBoard／sandtable／relationGraph／gacha／shop／seasonPass | 各頁 | 正常（讀碼） |
| 大廳底欄五格 | 子選單／培育院／任務牆 | 正常 |
| 「更多」14 格、諸侯榜「看天下」 | pickMore | 正常 |
| 培育院入口、底欄、☰、返回 | _enterFromNurtureHub 等 | 正常（學府那條見上） |
| 今天三件事 3 個 target | season／hallBoard／generalList | 正常 |
| 首年目標「前往」 | street／season／letters／功能 | 正常 |
| 內政頁 → 招賢／外交／倉庫／紅顏 | 各頁 | 正常 |
| 內政頁 → 晨報板 | _openJournalHub | 已修（背景未掛好時內政關掉、什麼都沒出） |
| 晨報板 → 武將日誌／戰報／挑戰賽／許願 | 子面板 | 已修（未掛好無聲） |
| 許願（任務牆、背包等） | _openWishAltar | 已修（同上） |
| 教官卡詳情／天命商店／名士占卜／奧義圖鑑 | 各彈窗 | 已修（未掛好無聲） |
| 畫面 JSON 按鈕綁定 | 腳本比對 buttonId 與版面 | 綁定的 id 都存在；舊商城分頁列本來就隱藏 |

## 修了什麼
- LobbyScene.ts：學府空狀態 toast；學府卡媒人路徑直接開窗（_openMatchmakerDialog 參數型別收窄為 promptType）；_buildHallCast 導流與自薦標記不掛孩童；8 個入口未掛好時呼叫 _showNotOpenYet。
- LobbyRecordsPanels.ts（榮譽牆）、LobbyCodexPanels.ts（奧義圖鑑）：同上。
- tests/DeadButtons.test.ts：5 例。

## 只列出不做（需裁決或屬新功能）
1. 第一年六少年都是 15 歲：大廳沒有大人時，晉升導流卡沒有入口（改前是點了沒按鈕的「！」，現在不掛）。要不要讓孩童轉述系統導流，或改成固定卡片，需裁決。
2. 導流卡只能點掛「！」的武將才看得到；大廳沒人在場就看不到。固定卡片屬新介面。
3. 仍會無聲的邊角（只在掛載失敗或資料缺時）：_openRedFaceOnDemand／openRedFaceShowcase、openRetireReview（有事件自動呼叫，加提示會誤跳）、名將版本圖鑑、_openHallDetailById 的 _hallDialogStateFor 回 null、openVolunteerTask 回 false、招賢館查看武將找不到設定。

## 沒驗到
- 沒有在 Cocos 實機或預覽點按；「正常」列是讀碼加腳本判定，各頁面內部（控制器裡的次層按鈕）沒有逐顆走。
- 大地圖、大街、學府行動版等指定不動的範圍沒看。
- 「10 個入口未掛好」只用空宿主模擬，沒重現背景掛載時序。

## 驗證
- DeadButtons：改後 5/5 綠；還原 assets 後 0/5（先紅）。
- I18nMissingKeys 4/0、UiSelfDrawGuard 4/0、ResourceBypassGuard 5/0、IterableSpreadGuard 3/0。
- MatchmakerDialog 3/0、MatchmakerFlow 6/0、HallChildLines、HallWalkerPlan、HonorWallOpen、LobbyHallScreenBinder、LobbyHallReportLoopE2E、TreasureCodex、UltimateCodexController、JournalHubScreenSpec、FirstYearGuide、CostCrashMore、DestinyShopController、GeneralJournalEntryWiring 全過。
- FirstYearYouthAcademy 6/1：「第二年春天…少年主動來找」期望 lu-su 得 zhao-yun；還原 assets 後同樣失敗，是基底既有。
- check-ts-syntax 通過；i18n-requests-check、check-resource-bypass、check-api-bypass exit 0；tsc -p tsconfig.test.json 0 錯；tscall TS2304/2552 為 0。
- 未跑全套 test:unit，未 push。

## 改疊 r16（2026-12-28）
- 套法：r16 → `r16-dc-48-49-51` → `r16-dc-55-codex-tabs` → `docs/patches/r16-dc-54-dead-buttons.patch`。
- 衝突只在 `_buildHallCast`：保留 r16 的少年來訪（來訪卡可掛在來訪少年頭上，點下去就是那張卡），其他導流只掛大人。
- 重跑：DeadButtons 5/5、FirstYearSixYouths 22、FirstYearYouthAcademy 11（上面寫的那條失敗在 r16 已不存在）、大廳與導流相關、四守門、兩項 bypass、tsc 0、全檔型別 356。
