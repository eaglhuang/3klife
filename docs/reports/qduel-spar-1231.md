# 玩家切磋 ?qduel=1 增量 (qduel-spar-1231c)

## 基底
- 1231c 套在 r13＋1231a＋1231b 上（1231b 在 1231a 之上）。在乾淨工作樹依序 git apply 1231a→1231b→1231c 皆通過。

## 本次完成（仍鎖 PREVIEW＋?qduel=1）
- 子女免傷改用家族登記：shared/family 的 kind 為 biological／adopted／retainerChild 即免傷，不分成年（DuelSpar.ts sparFamilyChild；DuelSparFlow.ts sparCandidateOf 帶 isChild）。配偶與無登記不算。
- 「10%」不再寫死：選模式說明的 10% 由 life-duel.json sparFriendlyInjuryChance 代入；後備字與 i18n 申請檔改為 {0}。
- 道場「找人切磋」：ui/components/lineage/LineagePagesView.ts 頁尾按鈕（僅道場頁、橫拿在抽傳承卡左、直拿在頁尾上一列）。流程在 ui/life/cocos/DuelSparLaunch.ts：名單＝在城且 checkDuelInvite 通過者，附願意／看心情／不太想（接受率＝對自家可派武將的平均友誼＋修正，分級 ≥0.6／≥0.3／其餘）。空名單顯示說明文字。沿用同一 DuelSparPanel、atArena＝true、同一寫回（好感 applyFriendshipAction、輕傷 injureGeneral）。
- 載圖失敗：DuelSparPanel.loadFrames 逐人 try/catch，失敗回 null，改用徽章，不丟例外。
- DuelStageView、DuelSim、DuelInvite 未改。

## 未完成／需注意
- 道場按鈕的版面未在遊戲內目視確認（頁尾已三等分，新鈕是加在旁邊或上一列）。
- 道場釋放呼叫點：ui/components/lineage/LineagePagesView.ts（PageBack 按鈕先 disposeDojoSpar；paintLineagePages 對 root 掛 NODE_DESTROYED 也呼叫）。等待中的選人窗或演出離開時，panel.destroy 會以 null 結束流程；此行為由既有 runner reset 測試覆蓋，NODE_DESTROYED 的實際觸發只做了靜態檢查，未在引擎內實測。
- dojoSparRowsOf（名單純函式）已有 6 條單元測試（LifeDuelSparDojo）：空名單、單人、重傷排除、三級接受度、輕傷互抵、名字帶出。
- 季序假設（任務服務 season＝session.currentSeasonIndex）未實測。
- 接受率為粗估（平均友誼），實際仍以既有 seed 擲骰決定。

## 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦：SparInjury 5/5；LifeDuelSpar 15/15（新增：家族子女免傷、成年子女免傷、非子女仍可能受傷、接受率與分級、10% 不寫死）；LifeDuelSparDojo 6/6；LifeDuelSparFlow 8/8；LifeDuel 16/16；I18nMissingKeys 4/4；UiSelfDrawGuard 4/4。未跑全套。
- check-resource-bypass.js exit 0（無新增，減少 19 處）；check-api-bypass.js exit 0（減少 1 處，資訊）。
- i18n-requests-check：無錯（既有無關警告）；「知道了」與既有 key 同字，為 WARN 非錯誤。

## 自查
① 有得選：是（大街與道場兩個入口）　② 有回應：是（拒絕、名單為空、結果、受傷提示）　③ 接得上：是（寫回兩入口共用）　④ 可以調：是（life-duel.json 係數；接受率修正在 checkDuelInvite 的 cfg）
