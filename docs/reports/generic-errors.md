# 籠統錯誤盤點（底：1434115db4＋acad/fix.patch，行號以此為準）

## ① 籠統／不清楚的錯誤
| 檔:行 | 玩家動作 | 底層原因（檔:行） | 本次 |
|---|---|---|---|
| AcademyFlowController:680 | 大廳點學府 | save.read／rng.issueSeed 失敗：E190、E199（AcademyHostCommands:73、LocalApiAdapter:234）、存檔格式壞（GameAcademySaveStore:427） | 草稿1 |
| AcademyFlowController:1085（經 :1191） | 進修業畫面 | syncTask：E330、E35x（AcademyApi.syncTask；QuestCommands:32） | E330 已修；E35x 草稿2 |
| 同上（經 :1742） | 訓練／休息／外出推進回合 | task.advance／clearGate：E330、E352～E355 | 同上 |
| 同上（經 :1421/:1731/:2742） | 夏訓、行動、換戰法 | 非 AcademyActionError 的程式例外 | 保留通用句 |
| :1047（enroll.err.failed） | 入學 | E330（acad 已修）、其他例外 | 保留 |
| :988 | 入學被擋 | 原因代碼 child-captive 等直接顯示（NurtureService:73） | 已修 |
| :1079（sess.err.action） | 修業中各動作 | 打斷點列舉、事件／特質代號（AcademyTrainingEngine:398,488,1532,1663） | 已修 |
| :1760 sess.err.save | 送出回合 | 任何 academy.step 失敗都報「存檔失敗」，含 E380～E382（AcademyStepRule:66,81） | 草稿3 |
| :1431、:2095、:2326、:2917 sess.err.save | 夏訓、食堂、風華祭、切模式 | 落盤失敗 | 語意正確，不動 |
| LobbyScene:3609、4158、7924、8237、8373、8469、8571、8668、9119、9217、9231 | 培育、內政、招賢、轉職、結緣、擇路、提親、俘虜、送禮、占卜、預言 | 直接顯示 error.message（NurtureService:356、LegacyService:146、BreedingService:399、PlayerSaveService:874-1399、程式例外英文） | 已修 |
| LobbyScene:10035 | 換季 | 任何例外；含另一分頁較新進度（PlayerSaveService:1344） | 中文原因已帶出；其餘草稿6 |
| LobbyScene:10106 | 抽卡後入冊 | 寫名冊／存檔失敗 | 語意正確 |
| LobbyScene:6833 任務行動失敗 | 派任務 | 例外（規則拒絕另有 result.text） | 保留 |
| ShopMainController:93／JobChangeController:196 | 買物品／轉職令 | grant、扣款、落盤例外 | 草稿4、5 |
| LifeListingBoardPanel:239 | 下架 | not-found／already-settled／no-api／not-yours／grant-failed（GameSession:10588） | 前三個已修；後二草稿7 |
| LifeMarketSellController:73,85 | 市集出售 | 例外或未列的 reason | 草稿10 |
| OathHallController:252,276、SaveRecoveryNotice:168、BagFlow:166,190、WarehouseFlow:119-135、Deck/LeadSelect | 結義、存檔匯入匯出、背包、倉庫、編組 | 寫檔／指令例外 | 原句可接受，不動 |
| SageOracleController:276,299、HallBoard:58、DomesticPanel:322 | 預言、接榜、內政 | 列舉外的 reason（現行型別都已列） | 到不了，不動 |

## ④ 內部字串外露
| 檔:行 | 內容 | 本次 |
|---|---|---|
| LobbyScene 上列 11 處、RetirementFlowController:156、GachaFlowCoordinator:1119 | err.message（含 [Service] 標籤、id、英文） | 已修（PlayerErrorText：中文白話照顯示，否則用原本的現成句） |
| DestinyOpeningController:334 | `開局失敗：${err.message}` | 未修：兩支既有測試要求帶原始訊息（DestinyOpeningController、LobbyOpeningPanels） |
| DestinyOpeningController:175 | 無法操作（英文代碼） | 草稿9 |
| GeneralListComposite:1194-1506 NPC 對話、LoadingScene:882 預覽、LobbyScene:2815/2838 QA | 開發用畫面 | 不動 |

## 補丁分塊（fix.patch，可用 git apply --include= 取捨）
| 塊 | 檔 | 相依 |
|---|---|---|
| A 學府（被擋原因、代號、修業中 E330） | AcademyFlowController、NurtureFlowController | PlayerErrorText |
| B 大廳提示 | LobbyScene | PlayerErrorText |
| C 退役、抽卡 | RetirementFlowController、GachaFlowCoordinator | PlayerErrorText |
| D 下架原因 | LifeListingBoardPanel | 無（無測試） |
| 基礎＋測試 | PlayerErrorText(.meta)、tests/PlayerErrorText.test.ts（測 A、B） | |
| driver.patch | TenYearPlayDriver isGovernor 同 LobbyScene | 十年 1/1 通過 |

注意：玩家自取的名字若含 3 個以上小寫英文字母，含該名字的原因句會退回通用句。

## 驗證
tsc（tsconfig.test.json）0 錯；相關套件過（回退 Academy 修法時 PlayerErrorText 2 紅，套上 4/4 綠）；十年驅動過。全套 23811 過、5 紅：缺圖檔／美術清單類（hall-bleed、lite 底圖、npc 頭像、虎符框、武將圖清單），與本次改動檔無關。
