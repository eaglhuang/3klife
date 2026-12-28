# ② 動工點（r13＋fix-r13；路徑省略 assets/scripts/；行數為估計）
指紋＝tools_node/rule-ver-fingerprint.js，範圍是 shared/、core/api/localserver/、core/systems/nurture/。碰到就要 RULE_VER+1 並 --write。

| 題／選項 | 要改 | 約行 | 會動到的測試 | 指紋 |
|---|---|---|---|---|
| 1a 畫面改 60【年齡】 | ui/core/RetirementFlowController.ts:7,52；ui/components/GeneralListComposite.ts:1222 附近「65 歲起」 | 4 | tests/retirement-flow.test.cjs:11（64 歲被排除，要改）、RetirementFlow*、RetirementConfirmGate | 不變 |
| 1b 維持 65、改強制線【年齡】 | core/managers/GameSession.ts:11315-11331；core/systems/GeneralAging.ts:19 | 5～20 | RetireDualTrack、SpiritRelic、RetireLegacyFlowE2E | 不變 |
| 1c 取消主動【年齡】 | 刪 RetirementFlowController 與 GeneralListComposite 退役列（1110-1260） | 減 200+ | RetirementFlow* 全部、RetireDualTrack；媒介與傳家裝備要另找入口 | 不變 |
| 2a 併入快照 | core/services/PlayerSaveService.ts:219,754,892；GameSession.ts:12636,13058；LegacyService.ts／GeneralArchiver.ts 讀寫；CloudSaveSync.ts:73 一帶合併 | 80～150 | SaveKeepUnknown、SaveRestartBackup、SaveSwapRecovery、CloudSave 類 | 只改上列不變；動到 shared/ 或 localserver/SaveCommands 會變 |
| 2b 只有匯出附帶 | core/services/PlayerSaveExport.ts:5-110；localserver/SaveCommands.ts | 40～70 | PlayerSaveExport | 改 SaveCommands 就變；雲端仍缺 |
| 3a 子嗣給專屬欄【強弱】 | core/systems/BreedingSystem.ts（生子處）；GameSession.ts:2289-2313 接 UltimateLevelEffect.ts:21 | 30～60＋資料 | UltimateSlotUnlock、AcademyGraduat*、GenerationCycleE2E | 不變（獎勵若寫進 nurture/ 則變） |
| 3b 改送傳承奧義【強弱】 | GameSession.ts:2289-2313（寫 inheritedUltimates） | 20～35 | AcademyGraduationSettle、AcademyGraduateCommand | 不變 |
| 3c 改別的獎勵【強弱視內容】 | 同上＋i18n | 15～30 | 同上 | 同上 |
| 4a 啟用後併入可施放【強弱】 | GameSession.ts:9509-9514 讀 familyArt，併進 buildBattleConfig（BattleRoster.ts:316）的 inheritedUltimates | 15～25 | LineageFamilyArt*、ChildUltimateWiring；出征提示與武將頁也要吃同一份 | 不變 |
| 4b 標明未開放 | core/systems/nurture/AcademyLineageEntryView.ts:110-135＋i18n | 5～10 | AcademyLineageEntryView | **變** |
| 5a 學府也擲【強弱】 | GameSession.ts:2289-2313 呼叫 core/systems/ChildUltimateAwaken.ts 的 childUltimateCandidates | 25～40 | ChildUltimate*、AcademyGraduat*、TenYearPlay（亂數序） | 不變（寫在 nurture/ 則變） |
| 5b 保底【強弱】 | core/services/NurtureService.ts:614-640 | 10～20 | ChildUltimateWiring、Nurture | 不變 |
| 5c 維持（只在畫面說明先培育後學府） | ui/core 學府入學提示＋i18n | 5～10 | 學府畫面測試 | 不變 |

建議順序：1a → 2a → 3 與 4 一起定「子嗣拿什麼」→ 5。
