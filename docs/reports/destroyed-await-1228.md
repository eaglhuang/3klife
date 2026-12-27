# 元件 await/then 後讀 this.*（ui/components 全掃；路徑省略 assets/scripts/ui/components/）

前提（推定，無引擎原始碼）：銷毀後幀末清空元件自有欄位（物件/函式→null、字串→''、數字/布林保留）。

## 已修（每項有紅綠測試 tests/ComponentDestroyedAfterAwait.test.ts）
檔:函式｜修了｜理由
PremiumFrame.ts:refresh｜修了｜sheen 後讀 this.node
PremiumButton.ts:refresh｜修了｜buttonSkin 後讀 this._opts.icon
BattleScenePanel.ts:_showOperationGuide｜修了｜this.node.isValid、this._guideHost.node
BattleHUDComposite.ts:playTacticFlash｜修了｜this.node.isValid
ResultPopupComposite.ts:show／轉向重建 then+catch／_showVictoryPanel catch／playAwakeningFreeze｜修了｜this.node
ActionCommandComposite.ts:mount catch、BattleLogComposite.ts:mount catch｜修了｜_flushReadyWaiters 讀 null.length
BattleHUD.ts:onLoad、_initialize（成功與失敗路徑）｜修了｜_readyWaiters／_unsubs 為 null
ResultPopup.ts:showResult（兩處）｜修了｜this.node／skinResolver
ToastMessage.ts:_present｜修了｜this.node.active
GeneralPortraitPanel.ts:show、GeneralPortraitComposite.ts:show｜修了｜this.node
GeneralDetailComposite.ts:show（DS3、舊版）、_switchToDs3Tab、showEquipSlotForPortrait｜修了｜this._chrome／this.node
GeneralListComposite.ts:show、_remount、_repopulate、_retireSelected、previewNpcDialogueDevSmoke｜修了｜this.node／_allGenerals
EliteTroopCodexComposite.ts:show、_refreshCodex、_renderCodex、_bindRow、_assignRowSprite、_applySelectedArt、_applySelectedEntry、_loadSpriteFrame、_loadCodexArtSpriteFrame｜修了｜_binder／_spriteFrameCache／_entries
LobbyMissionDetailDialogComposite.ts:show、_ensureContentAssets、_emitAction｜修了｜_contentBinder／this.node
TigerTallyComposite.ts:_isLoadSeqCurrent、_loadSpriteFrameWithFallback｜修了｜_cardLoadSeq／_warnedFallbacks
TigerTallyDetailComposite.ts:_applyArt｜修了｜_artImage.node
UIScreenPreviewHost.ts:applySkinVariant｜修了｜_binder

## 列管（未改）
檔:行｜列管｜理由
MaterialPlate.ts:87,144｜列管｜確定會炸（null.tint）；本頭不含修正（本機 9e849e297），依指示不處理
UltimateSelectPopup.ts:112｜列管｜this._resolver 為 null 會丟錯，但被 try/catch 接住只記 warn
GeneralListComposite.ts:1373-1392 _runNpcDialogueTest｜列管｜被 catch 接住；開發工具，銷毀後會多跳「對話測試失敗」toast
UIScreenPreviewHost.ts:374-379 _installSyncedInteractionSidecars｜列管｜會丟但 showScreen 以 _isHostUsable 吞掉
GeneralDetailComposite.ts:446-450 _switchToTab、:182 之後｜列管｜switchSlot 銷毀後自身先丟（_eventBus），走不到
BattleSettings/EnemyThinking/TurnBanner/UnitInfo/TigerTallyDetail.show/Sandtable/LobbyLeaderboard/NeedDeployHint/ToastMessageComposite/BattleHUDComposite.show/VictoryResultComposite.show/DeployComposite.mount/TigerTally.mount/BattleLog、ActionCommand try 段｜列管｜mount() 後讀 this.node；推定 CompositePanel.mount 銷毀途中自身先丟錯而走不到
core/CompositePanel.ts:mount、switchSlot（範圍外）｜列管｜await 後讀 skinResolver／_lazySlots／_eventBus，銷毀後 mount 會 reject（未捕捉）
core/UIPreviewBuilder.ts:buildScreen、populateList（範圍外）｜列管｜buildScreen 在 _preloadFonts 後讀 this.skinResolver
掃描誤報：BattleSupportRow:599、BattleEnemyStrategistChip:118、BattleResourceBar:423、HallStageCrowd（_showToken 擋住）、YearEndCeremony:510、PayrollGift:200（render 有 !body）、StyleCheck（getter）、VictoryResult._setAvatar、GeneralRingAvatar/AvatarFrame（非 Component，node 不清）
學府檔（AcademyMobile*、AcademyLessonTimeline、AcademySessionPage、AcademyWideSessionLayout）、UltCutinOverlay.ts｜未改｜不在 ui/components，本次未掃
