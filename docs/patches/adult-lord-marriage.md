# adult-household-1228b：當家未成年（或年齡不明）不可成親

## 判定（一處）
`GameSession.isAdultHousehold()`：當家＝帶隊主將 `_leadGeneralId`（不看出戰替補）。沒選主將、名冊上那筆沒年齡、未滿 18 → 否。
第一年改造存檔（`isCivilianYear()`）整年否：當家是百姓主公、身邊都是少年，換成年人帶隊也不放行。隔年起看帶隊主將。
年齡判定沿用 AdultGate／AgeGate（`isAdultGeneral`）。不加存檔欄位、不改 RuleVersion（指紋一致）、不動 localserver。

## 擋了哪些
| 路徑 | 位置 |
|--|--|
|首子／生成型、高門求親、聯姻外交、媒人|都經 `enrollSpouse`（重複判定之後、任何名冊異動之前）|
|結緣好感（bond）|**不經 enrollSpouse**（直接 `_family.addSpouse`），在 `enrollBondSpouse` 走同一判定|
|媒人禮金|`enrollMatchmakerSpouse` 在扣款前擋（不是扣了再退）|
|名門求親彈窗|`respondMarriageProposal(應允)` 不成立、不給聘禮、提親保留；可婉拒|
|提親門檻、媒人開張|`bondMarriageThreshold`＝null；`matchmakerOffer` open=false|
|年末名門提親、諸侯聯姻提親事件|不產生|
|畫面|大廳提親面板（擲骰前擋，不扣好感）、大街角色牌顯示原因、求親彈窗顯示原因、媒人失敗提示、配偶吃醋彈窗不開|

命令層失敗沿用 `FAMILY_SPOUSE_NOT_ELIGIBLE`（改訊息要動 localserver、會變指紋，故沒改）。
翻譯申請 `i18n-requests/PROG-adult-household-1228b.json`（1 鍵 `ui.marriage.household_minor`，內建中文在 AdultGate）。

## 舊存檔已成的婚姻
不動。測試：當家改成 15 歲後存讀檔、換季，配偶與名冊照舊。

## 戀愛內容盤點
- 同一判定已修：提親、媒人、求親彈窗、聯姻事件、吃醋彈窗。
- 沒改（不是當家的婚戀）：送禮（一般好感，對象年齡限制照舊）；LifeBonds 知己／結親、配種、街景故事、扔物與雙人互動都是武將對武將，各自看雙方年齡。
- 首年目標沒動（另支處理）。改造第一年的「迎娶配偶」在本支之後無法完成，需要那一支一起上。

## ③ 一般流程當家何時未滿 18 或不明
- 開局：核心主將六人為 28～30 歲，不會。generals.json 274 人全部有年齡、最小 25。
- 未滿 18：玩家把帶隊換成 15～17 歲的人（開局少年學府結業後、自家孩子結業後）；或原主將亡故／退役／被俘時自動接任挑到少年（`pickStartingLead` 依序：張飛、統率最高者，不看年齡）。
- 不明（沒有主將）：舊存檔沒有 `leadGeneralId`（2026-10-11 前），進大廳時 `fillVacantLead` 會補一位（每個工作階段一次）；玩家自己清空；測試直接 `startNewGame`。
- 成年當家會不會因年齡欄缺漏被誤擋：真資料查不到缺年齡的來源（generals.json 全有；2026-03-31 版 5 筆也全有；生成配偶、救出女將、求親對象都寫 age）。判定只看名冊那筆、不退回模板，所以若某舊檔名冊缺 age 會被擋。手上沒有真實玩家舊存檔；`tests/fixtures/save-migrations` 的合成舊檔沒有 age 也沒有主將。
- 沒主將的舊檔在補主將之前會被擋（寧可擋）。

## 供裁定：只擋改造存檔
`isAdultHousehold()` 開頭加一行 `if (!this.isReworkSave()) return true;` 即可（一般流程回到只看對象年齡；測試的 17 歲／不明／沒主將三組要跟著改）。
已知取捨：改造存檔第二年起，換一位成年人帶隊就能成親（少年主將要到 18）。

## 改到的舊測試
MarriageProposal、CaptiveJoinedClears 的前提原本沒有主將，補上成年當家。

## 沒驗到
沒實機、沒截圖；畫面端（大廳提親面板、大街角色牌、媒人與吃醋彈窗）沒有自動測試，只有求親彈窗有。沒跑全套。

## 三個底
| 底 | 補丁 | 差異 |
|--|--|--|
|1228-b c4fdc4985a|wk/adult-household-1228b.patch（wt-adult 本地 commit df3dfd1c63，未 push）|完整版|
|1228-a e01aa3df5e|wk/adult-household-1228a.patch|該底沒有第一年改造（無 `isCivilianYear`）：拿掉那一行與改造存檔測試|
|1227-b 659787eed4|wk/adult-household-1227b.patch|同上|

三個底各跑過 tsc（0 錯）。套件：b＝Household/Gate/SpouseSources/MarriageProposal/CaptiveJoinedClears/MatchmakerFlow；a、27＝Household/Gate/MarriageProposal/CaptiveJoinedClears。
1228-a／1227-b 沒有改造流程，上面「第一年改造」「只擋改造存檔」兩段不適用。
較大一輪（約 30 套含 Year1、FirstYear、WorldStage、LifeBonds）只在 b 跑過，當時僅 CaptiveJoinedClears 前提需補主將。
突變（判定改成永遠放行 → Household 5 項紅）是在改底前的版本跑的。

> 檔名：adult-lord-marriage-{1227b,1228a,1228b}.patch。1228-b 版全測 23207 過／1 紅（底頭既有：框圖檔案守門）／4 略；6e80ba9e68 上可套。1228-a 版另有 adult-lord-paths-1228a.patch 接在後面。
