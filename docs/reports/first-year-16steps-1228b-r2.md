# 第一年 16 步重走（1228-b 48fb73563，firstYearRework 開）

## 結論
新開檔可一路走到第二年春（Y2S1）第一堂課，沒有遇到卡死。唯一明確缺口：打贏夜襲後**少主沒有入籍**（名冊 16→16、家人 []，只排入祖茂劇情小卡）。
限制：無畫面、沒點 UI。出戰前「編制」窗被腳本略過（_loadoutGate 置否，LobbyScene.ts:2274 的路沒驗）；戰鬥由 BattleController 代打；六少年相識與夏季交情是代走，不是按鈕。

## A 秋天打輸能否馬上重打：可以（實跑）
- 沒打就按換季：彈窗「黃巾還在城外／打贏城郊這一仗，才能進入冬天。輸了不扣任何東西，可以馬上再打。」鈕「前往、先回大廳」（LobbyScene.ts:9396-9404），季節沒動。按「前往」直接開 yellow-turban-outskirts。
- 輸 8 次：軍糧 725、兵 3000、民心 62、精力 100 全程不變；第 1、8 次後再按「前往」都照樣開戰。沒有次數或冷卻限制，不會因沒糧卡死（GameSession.ts:11174、11223）。
- **輸是用「撤退」做的**（ctrl.retreatBattle，即撤退鈕走的路 BattleUIBridge.ts:2381；戰鬥第 0 回合就撤）。打到被打敗沒有重現。
- **附帶發現（平衡）**：黃巾與夜襲各以趙雲/蔡琰/郭嘉當指定主將（蔡、郭實際由規則換成武將）、15 種子，代打與「我方回合完全不行動」**全部勝**（黃巾不行動第 10 回合守住、夜襲第 5 回合）。玩家除了撤退幾乎輸不了。
- 軍糧 0 的情況本輪沒實跑；既有 tests/FirstYearAutumnGate.test.ts 有「糧兵歸零有保底」一條，本輪沒執行。

## B 秋天 15 歲可出戰人數：夠（實跑）
- 開局名冊 6 人，開局皆 15 歲、秋天皆 15.5 歲：趙雲、黃月英、郭嘉、蔡琰、魯肅、孫尚香；劇情關下 6 人 checkSortieDeployable 全「可」。出戰最少 1 人（本次自動帶趙雲＋黃月英）。
- 劇情關外六人是「學府未結業」（春夏 getDeployableGenerals=0，屬預期）；秋冬劇情關靠特許出戰。打贏後名帖 10 位 30 歲成年可出戰。
- 重傷/陣亡：秋、冬劇情關輸了不扣精力、不陣亡不被擒；若仍無人可上陣，seasonGateStageId 回 null 放行換季（讀碼，GameSession.ts:11156 起）。「勝場中陣亡到只剩 0 人」沒實跑。

## C 冬夜襲 → 第二年：通，但少主入籍沒有（實跑）
- 沒打按換季：彈窗「今年最後一夜」擋住；撤退 3 次零消耗；「前往」可重開 first-year-winter-raid；打勝（第 5 回合）後放行。
- 換季前出歲末盤點卡「歲末銀 +20 紅封 +50」（FirstYearMoments.ts:41-45），收下後進 Y2S1。
- **7 歲少主：走不到**。勝後只有 pendingSeasonStories=first_year_zumao（文案 FirstYearFlow.ts:91-103「祖茂把一個七歲的孩子託付給你…」），沒有新增任何子嗣。
- 第二年春：大廳 _openAcademyFlow 有放行 → 六選一（6 人全列）→ 趙雲入學 → 第一次訓練，修業到第 2 回合。首年目標全數完成。

## 16 步表（實＝實跑；讀＝讀碼）
| 步 | 畫面會看到（檔:行） | 按哪裡／呼叫 | 狀態 | 卡在／差什麼 | 證據 |
|---|---|---|---|---|---|
| 春-1 | 「陳伯餅攤／吃胡麻餅／回小院歇歇」（FirstYearPancake.ts:9） | FirstYearPancakeEntry 兩顆鈕 | 部分 | 流程通；沒看到胡麻餅道具、陳伯交情、CL-64 | 實（大街鈕顯示沒看） |
| 春-2 | 目標「到行會接雜差，或到店裡學一次手藝」（FirstYearGoals.ts:84） | LifeWorkDesk.work(mkt_guild) | 走得到 | +15 銀；何管事交情沒驗 | 實 |
| 春-3 | 「大街相遇」對話（FirstYearMeetPage.ts:52） | 代走 markGeneralFirstMet | 部分 | 對話頁與點擊沒跑；交情 +10 沒驗 | 代走（LifeStreetEntry.ts:419 讀） |
| 春-4 | 「春天過去了／街坊熟臉孔／銀 +20」（FirstYearMoments.ts:31） | 換季 _onClickAdvanceSeason；回大廳補演 | 走得到 | 稱號只演出不存檔 | 實（卡是在秋季腳本呼叫時演；大廳掛點 LobbyScene.ts:5329 讀） |
| 夏-1 | 目標「夏天練成一次手藝，或接行會雜差」（FirstYearGoals.ts:90） | applyLifeSkillPractice(smithing) | 部分 | 只驗結算入口，進店修習鈕沒點 | 實 |
| 夏-2 | 同上 | LifeWorkDesk 行會 | 部分 | +20 銀；無乾糧 | 實 |
| 夏-3 | 目標條第 5 步 | settleLifeEncounter(郭嘉 +20) | 部分 | 聊天/送禮鈕沒跑；不做也能到秋天 | 代走 |
| 秋-1 | 「黃巾來了，回大廳按「出征」打城外一仗」（FirstYearGoals.ts:97） | _chooseSortieMode | 部分 | 無 mil_range 編制鈕；編制窗、街坊送糧畫面沒驗 | 實 |
| 秋-2 | 「城外守住了／護城鄰里／名聲+20 銀+25」（FirstYearMoments.ts:36） | 出征→代打→recordBattle | 走得到 | 無 | 實 |
| 秋-3 | 阿米十封名帖 | _offerAmiTenLetters（LobbyScene.ts:1249、7219）→pendingAmiLetters | 部分 | 是大廳彈窗，不是大街點阿米初登場；演出沒看 | 實（資料與入冊）／讀（UI） |
| 秋-4 | 10 位成年入冊（GameSession.ts:5492） | finishAmiLetters | 走得到 | 逐封拆開畫面沒跑 | 實 |
| 冬-1 | 「歲末盤點」卡（FirstYearMoments.ts:41） | 冬季按換季自動出 | 走得到 | 無銀兩/技能/夥伴數簡表 | 實 |
| 冬-2 | 無 | 無 | 走不到 | 除夕團圓、新年願望鈕：查「新年願望/CL-04」無實作（只有季節對白） | 讀 |
| 冬-3 | 夜襲＋祖茂卡 | _askSeasonGate「前往」→代打 | 部分 | **少主不入籍**；無信物道具（讀） | 實 |
| 二春-1 | 六選一（趙雲…孫尚香） | _openAcademyFlow→AcademyFlowController.enroll | 走得到 | 入學畫面沒看 | 實 |
| 二春-2 | 入學提示＋本期校訓 | act(TRAIN)＋confirm | 走得到 | 無 | 實 |

已知未做／本輪狀態：稱號與歲末銀在本頭已有（卡片實跑演出；稱號不寫進存檔）。

## 其他注意
- story.first_year.*、year1.first.* 等鍵不在 zh-TW.json（在 i18n-requests/ 待併），畫面靠程式後備中文；腳本裡的目標條印出的是原始鍵。
- 腳本中的「推進季度失敗」toast 是我的 _eventModals 假物件缺 reward() 造成，非產品問題；時鐘與發薪已完成。
- 腳本與紀錄：../out/steps/scripts/（run.ts、fight.ts、run-r2.log）。戰後消耗數值（兵/糧/精力）是腳本注入的，不代表實際戰損。

## 獨立覆核
- 少主未入籍：成立（GameSession.ts:1355 只排劇情卡；FirstYearFlow.ts:22-27 自註入冊未接）。
- 出戰前編制窗不會卡住黃巾／夜襲：靜態讀碼成立（SortieSetupController.ts:496、LobbySortieSetup.ts:313-323，糧補至 40）。
