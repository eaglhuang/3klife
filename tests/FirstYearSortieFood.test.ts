/**
 * FirstYearSortieFood.test.ts — 黃巾關軍糧不足 40 時街坊送糧（真 GameSession＋BattleSceneLoader＋BattleSceneFlow）
 * 只進本場帳本、不入庫：重開、再戰、戰後結算都不會讓玩家軍糧增加。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow } from '../assets/scripts/core/systems/FirstYearFlow';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { createGeneral, loadBattleSkillMetadata, loadEncounter, resolveBattleSortieInput } from '../assets/scripts/battle/views/BattleSceneLoader';
import { YELLOW_TURBAN } from './FirstYearAutoBattleSim';

// 用 require：靜態匯入會把整個戰場畫面拉進測試的型別檢查
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BattleSceneFlow } = require('../assets/scripts/battle/views/BattleSceneFlow') as { BattleSceneFlow: new (ctx: Record<string, unknown>) => { restartBattle(): Promise<boolean> } };

const ROOT = join(__dirname, '..');
const readData = (path: string): any => JSON.parse(readFileSync(join(ROOT, 'assets/resources', `${path}.json`), 'utf8'));
const LINE = '街坊把存糧搬來了';

/** 開一份新存檔並指定府庫軍糧；資料讀取結束後還原 */
async function withGame<T>(flag: boolean, food: number, run: () => Promise<T>): Promise<T> {
    configureFirstYearFlow({ firstYearRework: flag });
    services().initialize();
    const resource = services().resource as any;
    const originalLoad = resource.loadJson;
    resource.loadJson = async (path: string) => readData(path);
    try {
        const session = services().session;
        session.setRosterStore(new InMemoryRosterStore());
        session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        session.setAutoSave(false);
        session.setGeneralTemplates(readData('data/generals'));
        session.configureFamily(readData('data/family-config'));
        await session.startNewGameWithStarters(5, readData('data/generals'));
        const base = session.createSnapshot();
        await session.applySnapshot({ ...base, military: { ...session.military, food } });
        return await run();
    } finally {
        resource.loadJson = originalLoad;
        configureFirstYearFlow(null);
    }
}

async function sortieOf(encounterId: string) {
    const session = services().session;
    const encounter = (await loadEncounter(encounterId))!;
    session.setStoryStage(encounter);
    const general = await createGeneral(session.resolveLeadGeneralId(encounter.playerGeneralId), Faction.Player);
    return resolveBattleSortieInput(general, 'lobby', encounter)!;
}

/** 真的 BattleSceneFlow 再戰一次，回傳開場帳本軍糧與戰報內容 */
async function restart(): Promise<{ food: number; lines: string }> {
    const ctrl = new BattleController();
    ctrl.historicalPairs = null;
    await ctrl.loadData();
    await Promise.all([services().loadSkills(), services().loadSeasonModifiers(), loadBattleSkillMetadata()]);
    services().session.setStoryStage(await loadEncounter(YELLOW_TURBAN));
    const lines: string[] = [];
    const log = { append: (line: string) => lines.push(line), clear: () => { lines.length = 0; } };
    const noop = (): void => {};
    const flow = new BattleSceneFlow({
        getCtrl: () => ctrl,
        getBattleParams: () => ({ entrySource: 'lobby', encounterId: YELLOW_TURBAN, playerGeneralId: 'zhao-yun', enemyGeneralId: 'zhang-ning', selectedCardIds: [] }) as any,
        getCurrentEncounterId: () => YELLOW_TURBAN,
        getDeployRuntime: () => null, getHUD: () => null, getBattleScenePanel: () => null, getBoardRenderer: () => null,
        getBattleLogPanel: () => log as any,
        setPlayerGeneral: noop, setEnemyGeneral: noop, refreshBattleViews: noop, setIsAdvancingTurn: noop,
        getIsAdvancingTurn: () => false, setIsDrainingCombatVisual: noop, clearCombatVisualQueue: noop,
        cancelPendingSkillTargeting: noop, resetBridgeForRematch: noop,
    });
    assert.isTrue(await flow.restartBattle());
    return { food: services().battle.getSnapshot().playerFood, lines: lines.join('\n') };
}

export function createFirstYearSortieFoodSuite(): TestSuite {
    const suite = new TestSuite('FirstYearSortieFood');

    suite.test('新流程黃巾關：軍糧 0 → 本場 40，府庫不動', () => withGame(true, 0, async () => {
        const sortie = await sortieOf(YELLOW_TURBAN);
        assert.equals(40, sortie.input.food);
        assert.isTrue(sortie.neighborFood === true);
        assert.equals(0, services().session.military.food);
    }));

    suite.test('軍糧 50 不變、不提示', () => withGame(true, 50, async () => {
        const sortie = await sortieOf(YELLOW_TURBAN);
        assert.equals(50, sortie.input.food);
        assert.isFalse(sortie.neighborFood === true);
    }));

    suite.test('其他關卡不變', () => withGame(true, 0, async () => {
        services().session.setStoryStage(await loadEncounter(YELLOW_TURBAN));
        const general = await createGeneral('zhao-yun', Faction.Player);
        // 出戰特許留在黃巾關，只換交給帳本的關卡
        const sortie = resolveBattleSortieInput(general, 'lobby', (await loadEncounter('encounter-001'))!)!;
        assert.equals(0, sortie.input.food);
        assert.isFalse(sortie.neighborFood === true);
    }));

    suite.test('開關關不變（舊流程）', () => withGame(false, 0, async () => {
        const sortie = await sortieOf(YELLOW_TURBAN);
        assert.equals(0, sortie.input.food);
        assert.isFalse(sortie.neighborFood === true);
    }));

    suite.test('戰場再戰：開場帳本 40、戰報提示；重打多次府庫仍是 0', () => withGame(true, 0, async () => {
        for (let i = 0; i < 3; i++) {
            const r = await restart();
            assert.equals(40, r.food);
            assert.isTrue(r.lines.includes(LINE), r.lines);
        }
        assert.equals(0, services().session.military.food);
    }));

    suite.test('戰場再戰：沒補糧就沒有提示', () => withGame(true, 50, async () => {
        const r = await restart();
        const bonus = services().session.getSortieSupportSummary('zhao-yun').deputyBonus.startingFoodBonus;
        assert.equals(50 + bonus, r.food);
        assert.isFalse(r.lines.includes(LINE), r.lines);
    }));

    suite.test('戰後扣糧只從府庫原有的扣：原有 10，用掉 5 剩 5；用掉 15 剩 0（不含戰利品）', async () => {
        for (const [spent, left] of [[5, 5], [15, 0]]) {
            await withGame(true, 10, async () => {
                const record = await services().session.recordBattle(['zhao-yun'], 'player-win', { sortie: { lostTroops: 0, foodSpent: spent } });
                assert.equals(left + (record.aftermath?.food ?? 0), services().session.military.food);
                // startNewGame 不清戰鬥序號：留著會讓後面的套件誤補首戰連線券
                (services().session as unknown as { _battleSerial: number })._battleSerial = 0;
            });
        }
    });

    suite.test('首次開戰也把關卡交給出征帳本並提示（BattleScene 接線）', () => {
        const source = readFileSync(join(ROOT, 'assets/scripts/battle/views/BattleScene.ts'), 'utf8');
        assert.isTrue(source.includes('resolveBattleSortieInput(pg, battleParams.entrySource, encounter)'));
        assert.isTrue(source.includes('this.battleLogPanel?.append(neighborFoodLine())'));
    });

    return suite;
}
