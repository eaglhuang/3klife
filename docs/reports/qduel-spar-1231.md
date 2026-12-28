# 玩家切磋 ?qduel=1 增量 (qduel-spar-1231b)

## 基底
- 1231b 套在 1231a 上（1231a＝r13＋docs/patches/qduel-spar-1231a.patch）。git apply --check 通過。

## 本次完成（寫回接線，仍鎖 PREVIEW＋?qduel=1）
- 輕傷寫回：OfflineMissionService.injureGeneral（新，IMissionService 同步加；MissionEventKind 加 'injure'）。寫進既有 generalStates.injuredUntil（同人取較晚到期季），沿用 :89 受傷不可派遣、advanceSeason 到期清除、MissionSave.ts:95 存檔。
- 呼叫點：ui/life/cocos/LifeCityMapPanel.ts startSpar 的 then（只在 ?qduel=1 下有入口）。寫回決定為純函式 sparWriteBack（core/life/duel/DuelSparFlow.ts）：未結算、主角／未成年／子嗣免傷不寫。
- 好感：applyFriendshipAction('life_auto_greet', 對方)，經 GameSession 既有路徑，套 SEASON_FRIENDSHIP_CAP＝20（core/systems/SeasonFriendshipCap.ts，:1544 _allowSeasonFriendship），另有該行為每對每季 2 次。
- 受傷中的武將：候選標為輕傷，接受率 −20%。
- 友好輕傷係數：life-duel.json sparFriendlyInjuryChance＝0.1（總PM 1228-0820）。
- 同一場不重複：DuelSpar 記憶體鍵＋流程 runner；重開後是新的一場（種子隨機）。不新增存檔欄位。
- 文字（事實）：選模式說明寫 10% 輕傷、休養一季、子女與未成年不受傷；結果寫「好感已結算；受傷者休養期間不能派出」。

## 未完成（停下回報）
- 道場入口：ui/components/lineage/LineagePagesView.ts 內沒有切磋按鈕（grep 無「切磋」），:565–587 是頁尾按鈕排版，沒有對手名單與面板掛點。未接。
- 子女免傷：名冊武將沒有 isChild 欄位，只靠 stage（birth／unveiling）免傷。子女判定需總PM指定欄位。
- 季序假設：任務服務的 season 與 session.currentSeasonIndex（totalSeasonsElapsed）視為相同，未實測。

## 驗證
- tsc -p tsconfig.test.json --noEmit：0 錯。
- 聚焦：SparInjury 5/5（寫回→存檔→重載仍受傷、到期清除、取較晚季＋冪等、未成年不寫、成年寫、重複不寫）；LifeDuelSpar 10/10；LifeDuelSparFlow 8/8；LifeDuel 16/16；I18nMissingKeys 4/4；UiSelfDrawGuard 4/4。未跑全套；MissionProjection 只改了型別假件，未單獨跑。
- check-resource-bypass.js exit 0（無新增）；check-api-bypass.js exit 0（減少 1 處，資訊）。

## 自查
① 有得選：是　② 有回應：是（拒絕、結果、受傷提示）　③ 接得上：部分（大街寫回已接；道場未接）　④ 可以調：是（life-duel.json 係數）
