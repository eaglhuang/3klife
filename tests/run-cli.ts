/**
 * run-cli.ts — CLI 直接入口（由 tools/run-tests.js 以 ts-node 執行）
 *
 * 此檔案不依賴任何 Cocos 模組，僅串接純邏輯測試 + DeprecatedApiScanner。
 * 用途：在 CI 或開發機上不開 Cocos Editor 即可快速執行測試。
 *
 * 注意：path 以 require() 坐落在 async IIFE 內部，避免 Cocos Creator
 *        在編譯時將頂層 import 要求載入 Node.js 內建模組導致場景錯誤。
 */
import { TestRunner } from './TestRunner';
import { createDeprecatedApiSuite } from './DeprecatedApiScanner';
import { createYearEndRankingServiceSuite } from './YearEndRankingService.test';
import { createBondingSuccessServiceSuite } from './BondingSuccessService.test';
import { createEndTurnDeployGateSuite } from './EndTurnDeployGate.test';
import { createDeployMoveGateSuite } from './DeployMoveGate.test';
import { createAutoEndTurnHintSuite } from './AutoEndTurnHint.test';
import { createBattleRematchParamsSuite } from './BattleRematchParams.test';
import { createBondingAndEpithetPanelSuite } from './BondingAndEpithetPanel.test';
import { createJealousyPopupPanelSuite } from './JealousyPopupPanel.test';
import { createLifeSkillWorksSuite } from './LifeSkillWorks.test';
import { createTutorialScoutSkipSuite } from './TutorialScoutSkip.test';
import { createDuelToastHoldSuite } from './DuelToastHold.test';
import { createLifeSkillCatalogDataSuite } from './LifeSkillCatalogData.test';
import { createLifeSkillHighPerksSuite } from './LifeSkillHighPerks.test';
import { createLifeSkillPracticeEngineSuite } from './LifeSkillPracticeEngine.test';
import { createLifeSkillPracticeSaveSuite } from './LifeSkillPracticeSave.test';
import { createLifeSkillPracticePanelModelSuite } from './LifeSkillPracticePanelModel.test';
import { createLifeSkillPracticeQuotaSuite } from './LifeSkillPracticeQuota.test';
import { createLifeSkillPracticeHotspotsSuite } from './LifeSkillPracticeHotspots.test';
import { createLifeSceneLinesSuite } from './LifeSceneLines.test';
import { createAcademyMentorResonanceGlowSuite } from './AcademyMentorResonanceGlow.test';
import { createHeroRequestsSuite } from './HeroRequests.test';
import { createLineageRecordViewModelSuite } from './LineageRecordViewModel.test';
import { createEnemyNativeTallySuite } from './EnemyNativeTally.test';
import { createLineageInheritanceRateSuite } from './LineageInheritanceRate.test';
import { createLineageGeniusAndDefaultArtSuite } from './LineageGeniusAndDefaultArt.test';
import { createLineageInheritedArtSuite } from './LineageInheritedArt.test';
import { createLineageRareAwakenSuite } from './LineageRareAwaken.test';
import { createLineageTitlesSuite } from './LineageTitles.test';
import { createRitualCeremonyModelSuite } from './RitualCeremonyModel.test';
import { createSupportActiveSkillSuite } from './SupportActiveSkill.test';
import { createBattleSupportRowSuite } from './BattleSupportRow.test';
import { createBattleTouchEnlargeSuite } from './BattleTouchEnlarge.test';
import { createBattleBoardViewSuite } from './BattleBoardView.test';
import { createEnemyLastWordsSuite } from './EnemyLastWords.test';
import { createDuelArenaSuite } from './DuelArena.test';
import { createBondingJealousyMountSuite } from './BondingJealousyMount.test';
import { createYearEndCeremonyPanelSuite } from './YearEndCeremonyPanel.test';
import { createYearEndCeremonyMountSuite } from './YearEndCeremonyMount.test';
import { createYearEndCeremonyOrderSuite } from './YearEndCeremonyOrder.test';
import { createYearEndCeremonyDataSuite } from './YearEndCeremonyData.test';
import { createYearEndCeremonyCrowdSuite } from './YearEndCeremonyCrowd.test';
import { createYearEndCeremonyPodiumSuite } from './YearEndCeremonyPodium.test';
import { createYear1GoalsSuite } from './Year1Goals.test';
import { createAcademySchoolEventEngineSuite } from './AcademySchoolEventEngine.test';
import { createHeroWishesSuite } from './HeroWishes.test';
import { createBloodlineY3Y5EventsSuite } from './BloodlineY3Y5Events.test';
import { createBloodlineChildLedgerSuite } from './BloodlineChildLedger.test';
import { createFunStageLinesSuite } from './FunStageLines.test';
import { createStreetPraiseSuite } from './StreetPraise.test';
import { createFunPrenatalFamilySuite } from './FunPrenatalFamily.test';
import { createLifeProtoEntryWiringSuite } from './LifeProtoEntryWiring.test';
import { createLifeSceneArtSuite } from './LifeSceneArt.test';
import { createSharedBaseContractsSuite } from './SharedBaseContracts.test';

/**
 * 只在 Node.js CLI 環境（ts-node）下執行。
 * 在 Cocos Creator 預覽環境（Electron）中，`window` 是全域物件 → 跳過 IIFE，
 * 避免 process.exit() 殺掉 Cocos 的 Electron 預覽進程導致場景永遠卡在 loading。
 *
 * Unity 對照：相當於 #if UNITY_EDITOR 條件編譯，讓程式碼只在編輯器工具鏈中執行。
 */
if (typeof window === 'undefined') {
(async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    const runner = new TestRunner();

    // 自動掃描 tests/*.test.ts 與 tests/ucuf/*.test.ts：模組匯出的 create*Suite() 一律註冊。
    // 新增測試檔不必再改本檔（避免多條 PR 同時在此追加而互相衝突）。
    // Unity 對照：像 Test Runner 自動蒐集 [Test] 屬性，不用手動登記。
    // 刻意不註冊的檔案列在 SKIP（沿用原本未登記的狀態，不改變既有測試數）。
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    const SKIP = new Set<string>([
        'BattleCombatRegression', 'BattleSkillProfileAutoTargeting',
        'BattleSkillSourceTranslator',
        'ucuf/assetEvictionClosedLoop', 'ucuf/editableTextPanel', 'ucuf/sceneSwitchDispose.integration',
        'ucuf/specVersionDegradation', 'ucuf/validateTaskCardCli',
    ]);
    const discovered: string[] = [];
    for (const dir of ['', 'ucuf', 'mission']) {
        const abs = path.join(__dirname, dir);
        for (const f of fs.readdirSync(abs).sort()) {
            if (!f.endsWith('.test.ts')) continue;
            const key = (dir ? dir + '/' : '') + f.replace(/\.test\.ts$/, '');
            if (SKIP.has(key) || f.startsWith('atm-lang-')) continue;
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const mod = require(path.join(abs, f));
            const factories = Object.keys(mod).filter(k => /^create.*Suite$/.test(k) && typeof mod[k] === 'function');
            if (factories.length === 0) continue;
            for (const k of factories) runner.register(mod[k]());
            discovered.push(key);
        }
    }

    // Deprecated API 靜態掃描
    // __dirname = tests/  →  ../ = 專案根目錄
    const projectRoot = path.resolve(__dirname, '..');
    runner.register(createDeprecatedApiSuite({
        scanRoots: [
            path.join(projectRoot, 'assets/scripts'),  // 遊戲邏輯腳本
            path.join(projectRoot, 'extensions'),       // 編輯器擴充套件 .ts
            path.join(projectRoot, 'tools'),            // 工具腳本 .ts
        ],
        relativeBase: projectRoot,  // violation 路徑與 whitelist 均相對此目錄
    }));

    // --layer N 过濾：只執行指定 層的 suite
    const layerArg = process.argv.find(a => a.startsWith('--layer=') || a === '--layer');
    let layerFilter: 1 | 2 | 3 | undefined;
    if (layerArg) {
        const raw = layerArg.includes('=') ? layerArg.split('=')[1] : process.argv[process.argv.indexOf(layerArg) + 1];
        const n = Number(raw);
        if (n === 1 || n === 2 || n === 3) layerFilter = n;
    }

    runner.register(createYearEndRankingServiceSuite());
    runner.register(createBondingSuccessServiceSuite());
    runner.register(createEndTurnDeployGateSuite());
    runner.register(createDeployMoveGateSuite());
    runner.register(createAutoEndTurnHintSuite());
    runner.register(createBattleRematchParamsSuite());
    runner.register(createBondingAndEpithetPanelSuite());
    runner.register(createJealousyPopupPanelSuite());
    runner.register(createBondingJealousyMountSuite());
    runner.register(createYearEndCeremonyPanelSuite());
    runner.register(createYearEndCeremonyMountSuite());
    runner.register(createYearEndCeremonyOrderSuite());
    runner.register(createYearEndCeremonyDataSuite());
    runner.register(createYearEndCeremonyCrowdSuite());
    runner.register(createYearEndCeremonyPodiumSuite());
    runner.register(createYear1GoalsSuite());
    runner.register(createAcademySchoolEventEngineSuite());
    runner.register(createHeroWishesSuite());
    runner.register(createLifeSkillWorksSuite());
    runner.register(createTutorialScoutSkipSuite());
    runner.register(createDuelToastHoldSuite());
    runner.register(createLifeSkillCatalogDataSuite());
    runner.register(createLifeSkillHighPerksSuite());
    runner.register(createLifeSkillPracticeEngineSuite());
    runner.register(createLifeSkillPracticeSaveSuite());
    runner.register(createLifeSkillPracticePanelModelSuite());
    runner.register(createLifeSkillPracticeQuotaSuite());
    runner.register(createLifeSkillPracticeHotspotsSuite());
    runner.register(createLifeSceneLinesSuite());
    runner.register(createAcademyMentorResonanceGlowSuite());
    runner.register(createHeroRequestsSuite());
    runner.register(createLineageRecordViewModelSuite());
    runner.register(createEnemyNativeTallySuite());
    runner.register(createLineageInheritanceRateSuite());
    runner.register(createLineageGeniusAndDefaultArtSuite());
    runner.register(createLineageInheritedArtSuite());
    runner.register(createLineageRareAwakenSuite());
    runner.register(createLineageTitlesSuite());
    runner.register(createRitualCeremonyModelSuite());
    runner.register(createSupportActiveSkillSuite());
    runner.register(createBattleSupportRowSuite());
    runner.register(createBattleTouchEnlargeSuite());
    runner.register(createBattleBoardViewSuite());
    runner.register(createEnemyLastWordsSuite());
    runner.register(createDuelArenaSuite());
    runner.register(createBloodlineY3Y5EventsSuite());
    runner.register(createBloodlineChildLedgerSuite());
    runner.register(createFunStageLinesSuite());
    runner.register(createStreetPraiseSuite());
    runner.register(createFunPrenatalFamilySuite());
    runner.register(createLifeProtoEntryWiringSuite());
    runner.register(createLifeSceneArtSuite());
    runner.register(createSharedBaseContractsSuite());

    const summary = await runner.runAll(layerFilter);

    // CLI 退出碼：有失敗 → 非 0（可被 CI 捕捉）
    process.exit(summary.failed > 0 ? 1 : 0);
})();
} // end: typeof window === 'undefined' guard
