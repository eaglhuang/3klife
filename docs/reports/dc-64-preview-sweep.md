# dc-64 預覽開關全開清查（大廳／出征／戰後／季報／培育院）

底：`cloud/v66-r20`（503cf8fee5）。**是讀碼加單元測試，不是實際走畫面**（這裡沒有遊戲引擎）。路徑省略 `assets/scripts/`。
「核」＝我自己看過程式；「讀」＝子代理讀碼回報，我沒逐條複核。

## 已附補丁（`docs/patches/dc-64-sweep-fixes.patch`，r20 直接套）
| # | 位置 | 怎麼重現 | 修法 |
|---|---|---|---|
| 1 | `ui/components/ResultPopupComposite.ts:643` **卡住** | 直屏打完一仗（沒有阿米教學卡）：戰果頁掛在預設停用的 `Canvas/Popup` 下，沒打開宿主，整頁看不到。測試已重現（修前紅） | 直屏分支先打開宿主；收起時一併停用。**直屏請實機驗一次** |
| 2 | `ui/core/NurtureFlowController.ts:468` 卡住 | 沒有任何教官卡時按「英靈：未選」，畫面不變 | 提示「目前沒有可選的英靈卡」 |
| 3 | `ui/coreux/YearWrapBook.ts:121` 顯示 | `?yearWrap=1` 年度冊翻頁，彈窗標題頁碼停在 1 | 標題不放頁碼（內頁小標本來就有）；新鍵 `ui.yearbook.title_year` |

## 缺功能／有內容看不到（只列）
| # | 位置 | 現象 | 可選做法 | 核/讀 |
|---|---|---|---|---|
| 4 | `ResultPopupComposite.ts:422,841`、`battle/views/BattleUIBridge.ts:3110-3175` | 勝利（橫版）與直屏新頁都不顯示結算明細：俘虜處置、糧金民心獎懲、親自指揮、盟軍、虎符、教官券 | A 新頁加「明細」區　B 進季報／信箱 | 讀 |
| 5 | `ui/scenes/LobbyScene.ts:9829-9843` | 快轉跨季時季報區段整批不寫信箱（上繳、諸侯坐大、圍城倒數、薪俸） | 快轉也歸檔 | 讀 |
| 6 | `LobbyScene.ts` `_seasonSheets` | 重開遊戲後季度戰報只剩紀要（刻意只存記憶體） | 要存檔欄位才能留 | 讀 |
| 7 | `LobbyScene.ts:1438,5582`（`?trialPath=1`） | 十歲歷練只在大廳建立時檢查一次；之後滿 10 歲沒有入口；帳本只在記憶體（`:826`），大廳重建後加成消失、可重做 | 培育頁加入口；帳本要存檔欄位 | 核 |
| 8 | `ui/coreux/AcademyGradSeqPage.ts:56` | 結業只演典禮、成績單（橫版整段不演）；因子抽取、天賦覺醒、傳承入口看不到（含「啟用家學奧義」鈕） | 補演三段（學府組） | 核（直屏只演兩段）／讀 |
| 9 | `LobbyScene.ts:9656`、`13434` | 奧義圖鑑、虎符圖鑑寫好了但沒有任何入口 | 圖鑑分頁或大廳選單加入口（請裁放哪） | 核 |
| 10 | `ui/components/lineage/LineageCardDrawOpener.ts` | 「抽傳承卡」開一般轉蛋並提示卡池未開 | 卡池內容與機率要裁 | 核 |
| 11 | `core/systems/ItemDef.ts:45` | 傳道令沒有任何取得來源，「傳道」永遠不足 | 來源要裁 | 讀 |
| 12 | `ui/core/AcademyWhimsyCollectionListController.ts`、`AcademyAchievementChildPanel.ts`、`AcademyRankBoardView.ts` | 童言圖鑑、學府成就、結業風雲榜沒有入口 | 學府組接 | 讀 |
| 13 | `ui/life/cocos/BondCeremonyView.ts:36` | 結義典禮只有 QA 參數看得到 | 正式流程接上 | 讀 |
| 14 | `ui/scenes/lobby/LobbyRivalModel.ts:190`（`?moraleWarn=1`） | 沒有歷季民心，警告彈窗永遠不跳 | 要存檔欄位 | 讀 |
| 15 | `core/life/InteractionQuota.ts`、`ui/life/cocos/DuelSparTextZh.ts:27` | 切磋次數用完說「需花銀兩追加」，沒有地方追加 | A 改文字　B 做追加（價格要裁） | 讀 |
| 16 | `ui/components/character-ds3/CharacterDs3EquipChild.ts:66,116` | 裝備來源開著時，倉庫沒貨仍寫「尚未開放」 | 開著時改「沒有可穿的裝備」 | 核 |
| 17 | `battle/shared/TroopCommandInputs.ts` | 裝備穿了只有 `?troopCommand=1` 且係數大於 0 才影響戰鬥（目前係數全 0） | 等裝備加成數字裁定 | 讀 |
| 18 | `ui/components/character-ds3/Ds3BloodlineTree.ts:154` | 「看其他道場」是本機假資料 | 需要伺服器或隱藏 | 讀 |
| 19 | `ui/core/NurtureFlowController.ts:846` | 多位教官時「教官詳情」只看得到第一位 | 加左右切換 | 讀 |

## 寫著敬請期待（已知的刻意佔位）
培育院最後一段（`ui/core/NurtureHubModel.ts:52`）、其他四所學府、開場禮包（支付未接）、戰令部分獎勵（`ui/core/SeasonPassController.ts:37,60`）。

沒找到：畫面直接顯示翻譯鍵（字面鍵抽查，動態組的鍵與版面 JSON 沒逐一驗）。大地圖與糧倉沒發現要列的。

## 驗證（補丁）
ResultPopupPortraitHost（新）1/1、NurtureLegendaryMentoring 6/6、結算相關 6 組、YearWrapBook、各守門、四項檢查、tsc test 0 錯、TS2304/2552＝0（全檔 356）。整套沒跑。
