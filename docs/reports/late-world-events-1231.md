# 第 7～10 年天下大勢新事件（預覽版）
交件底：fbad04cdd9＋r13（cloud-qa/v66-on-fbad04cdd9-r13.patch，sha 77655944）。補丁 docs/patches/preview-late-world-events-1231a.patch 已在乾淨的 fbad04cdd9＋r13 上 git apply --check 通過。

## 1. 做法
- 18 件放 world-stage/late-world-event-catalog.json：16 件為季 24～39（第 7 年春至第 10 年冬），其中 12 件基本事件＋4 件後續；另 2 件為第 8 年起（季 28、32），給第 8～10 年加料。每件 2～3 選項，每項至少一得一失；數值與權重標暫定。
- 旗標 `?lateWorldEvents=1`，只在預覽建置生效，寫法同 IntelPurchaseModel；關閉時走原路徑。
- 併入：systems/LateWorldEvents.ts（旗標與年份窗）；WorldStageDirector.ts 的 runWorldStageSeason 增 4 行。directWorldStage 與存檔欄位未動。目錄無年份欄位，年份條件因此放在入口。
- 選項走向：花資源換關係、拿資源付關係代價、保守不動三類；諸侯台詞沿用既有台詞鍵，未新寫台詞。
- 效果種類：金（money）、糧（grain）、諸侯 relation 會寫回；民心（morale）、名望（prestige）、兵力（troops）已恢復在選項中，但見第 2 節。
- 文字：i18n-requests/late-world-events-1231.json（71 條，暫定）；繁中後備字在 WorldEventPendingText.ts。

## 2. 民心、名望、兵力：依賴 k209 之後
- 這三種寫入口在 v66-r13-to-r14 的 ui/core/LordFixRules.ts（origin/mailbox，mailbox/to-claude/attachments/cloud-qa/v66-r13-to-r14.patch）。預設關，需網址 `?lordFix=write` 才接上（planLordEffects / lordExtraWrites）。我在本地找不到名為 k209 的分支，僅依這份補丁確認欄位。
- 本補丁在純 r13 上：這三種仍只飄字、不寫回。要生效須疊 k209 之後，並開 `?lordFix=write`。
- 疊層後 PlayerStats 支援 gold、food、troops、fame、morale（LordFixRules.ts PLAYER_STATS）；名望對應目錄的 prestige。

## 3. 後續與存檔記憶
- 存檔不記得「哪件、選了哪個」：WorldStageSave（WorldStageTypes.ts:138–146）只有 lastSeason、kindLast、entryLast、deadGenerals。entryLast 只記出現的季（WorldStageDirector.ts:391，正規化見 :211–220），沒有選項欄位；選擇在 UI 結算（LordInteractionFlow）不回寫存檔。來訪佇列在記憶體（ui/core/LordVisitStore.ts:12）。要做「選了才出現」，缺一個「事件 id → 所選選項 id」的存檔欄位，本次未加、未改 SAVE_VERSION。
- 因此後續只能機率出現、不記得選擇：4 件後續以關係區間當觸發（trigger.relation，判定見 WorldStageDirector.ts:330）。例如 late_followup_grudge_petition 只在關係 −100～−25 時可抽。不是「選了 A 必定續 B」，未加存檔欄位。
- 驗證：directWorldStage 層級抽樣（16 件、季 24～39、種子 0～29），關係 −50 與 +50 兩組各有約 16% 的季×種子組合抽到後續。局中尚未觀察到後續觸發。

## 4. 既有問題清單（未改碼）
- 寫回範圍：LordInteractionResources.ts:20 applyPlayerDeltaTo 只寫金與糧；:32–33 applyNationDeltaToWorld 只寫 relation。LordInteractionController.ts:287 把基本與選項效果合併，飄字與結算共用，所以飄字會顯示未寫回的效果。
- 既有目錄：world-event-catalog.json 內涉及主公的 18 件中，17 件的選項含未寫回效果（41 條：player.prestige 13、player.morale 7、player.troops 6、actor.morale 6、actor.troops 4、actor.prestige 2、actor.money 3）；另 5 件的基本效果含未寫回項。
- 本批新事件的效果在純 r13 上只有 morale、prestige、troops 會飄字不寫回（見第 2 節）；其餘寫回。

## 5. 自查四題
- ①有得選：是。每件 2～3 選項，每項至少一得一失（測試鎖住）。
- ②有回應：部分。金、糧、關係當下寫回；民心、名望、兵力在疊 k209 前只飄字；之後的回應只靠關係區間，無留痕。
- ③接得上：部分。4 件後續靠關係區間近似，未確定，局中尚未觸發。
- ④可以調：是。數值與權重在資料檔，標暫定。

## 6. 測試與未完成項
- tsc -p tsconfig.test.json --noEmit：0 錯（最終版）。
- 聚焦測試（LateWorldEvents、WorldEventCatalog、WorldStageNewcomerBuffer、UiSelfDrawGuard）：22 項全過（最終版）。
- 全套 npm run test:unit：依協調者指示由他人執行，本次未跑。
- 十年走得完（18 件版、r13、第二選項、gentry 種子 1，1 局）：40 季、卡死 0、例外 0、負糧 0、破產 0；存檔往返差異為既有 roster 欄位（與旗標關閉時相同）。

## 7. 沒驗到
- 沒實看畫面（LordInteractionPanel 顯示與標題換行）。
- 第一年諸侯來訪暫緩路徑（LobbyScene:4566）未模擬。
- 後續在局中的實際觸發未驗證。
- 疊 k209 後的民心、名望、兵力寫回未驗證。
