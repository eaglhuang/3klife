/**
 * FirstYearStageProtection.test.ts — 第一年黃巾關（含重打）套穩贏數值，但不帶教學文字、引導與結算副作用
 * 真 GameSession＋BattleController＋BattleSceneFlow＋LobbyScene。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { EVENT_NAMES, Faction, GAME_CONFIG } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { configureFirstYearFlow, firstYearStageProtection } from '../assets/scripts/core/systems/FirstYearFlow';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { loadBattleSkillMetadata, loadEncounter } from '../assets/scripts/battle/views/BattleSceneLoader';
import { executeBattleEnemyDeployPhase } from '../assets/scripts/battle/runtime/phases/BattleEnemyDeployPhase';
import { resolveQuickSortie } from '../assets/scripts/ui/core/QuickSortieController';
import { SortieSetupController } from '../assets/scripts/ui/core/SortieSetupController';
import { firstYearSortieFood } from '../assets/scripts/core/systems/FirstYearFlow';
import { simulateStoryBattle, YELLOW_TURBAN } from './FirstYearAutoBattleSim';

// 用 require：靜態匯入會把整個大廳／戰場畫面拉進測試的型別檢查
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { BattleSceneFlow } = require('../assets/scripts/battle/views/BattleSceneFlow') as { BattleSceneFlow: new (ctx: Record<string, unknown>) => { restartBattle(): Promise<boolean> } };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { LobbyScene } = require('../assets/scripts/ui/scenes/LobbyScene') as { LobbyScene: new () => unknown };

const ROOT = join(__dirname, '..');
const readData = (path: string): any => JSON.parse(readFileSync(join(ROOT, 'assets/resources', `${path}.json`), 'utf8'));
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8');

/** 開一份「黃巾關已打贏過」的存檔（重打：不是首戰教學） */
async function withReplay<T>(flag: boolean, run: () => Promise<T>): Promise<T> {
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
        await session.applySnapshot({ ...session.createSnapshot(), clearedStageIds: [YELLOW_TURBAN], military: { ...session.military, food: 0 } });
        return await run();
    } finally {
        resource.loadJson = originalLoad;
        configureFirstYearFlow(null);
    }
}

/** 真的 BattleSceneFlow 開打（手動、代打與「再戰」共用的 controller） */
async function start(encounterId: string): Promise<{ ctrl: BattleController; lines: string[]; restart(): Promise<boolean> }> {
    const ctrl = new BattleController();
    ctrl.historicalPairs = null;
    await ctrl.loadData();
    await Promise.all([services().loadSkills(), services().loadSeasonModifiers(), loadBattleSkillMetadata()]);
    services().session.setStoryStage(await loadEncounter(encounterId));
    const lines: string[] = [];
    const log = { append: (line: string) => lines.push(line), clear: () => { lines.length = 0; } };
    const noop = (): void => {};
    const flow = new BattleSceneFlow({
        getCtrl: () => ctrl,
        getBattleParams: () => ({ entrySource: 'lobby', encounterId, playerGeneralId: 'zhao-yun', enemyGeneralId: 'zhang-ning', selectedCardIds: [] }) as any,
        getCurrentEncounterId: () => encounterId,
        getDeployRuntime: () => null, getHUD: () => null, getBattleScenePanel: () => null, getBoardRenderer: () => null,
        getBattleLogPanel: () => log as any,
        setPlayerGeneral: noop, setEnemyGeneral: noop, refreshBattleViews: noop, setIsAdvancingTurn: noop,
        getIsAdvancingTurn: () => false, setIsDrainingCombatVisual: noop, clearCombatVisualQueue: noop,
        cancelPendingSkillTargeting: noop, resetBridgeForRematch: noop,
    });
    assert.isTrue(await flow.restartBattle());
    return { ctrl, lines, restart: () => flow.restartBattle() };
}

function assertProtected(ctrl: BattleController): void {
    const player = ctrl.state.playerGeneral!;
    const enemy = ctrl.state.enemyGeneral!;
    const tactic = ctrl.getPlayerTacticPointState();
    assert.isTrue(ctrl.protectedRules);
    assert.isFalse(ctrl.tutorialBattle, '不可開教學旗標');
    assert.equals(player.maxSp, player.currentSp);
    assert.equals(tactic.max, tactic.current);
    assert.equals(10, services().battle.getTurnLimit());
    const foes = [...ctrl.state.units.values()].filter((u) => u.faction === Faction.Enemy && u.id !== 'zhang-ning');
    assert.equals('engineer,engineer', foes.map((u) => u.type).join(), '開場是保護指定的兩隊工兵');
    assert.equals(90, ctrl.state.playerFortressHp);
    assert.equals(90, ctrl.state.playerFortressMaxHp);
    assert.isTrue(ctrl.playerFortressAtRisk && ctrl.openingEngineerThreat);
}

export function createFirstYearStageProtectionSuite(): TestSuite {
    const suite = new TestSuite('FirstYearStageProtection');

    suite.test('重打黃巾關：開戰與再戰都套保護、敵將 30%、不帶教學旗標與教學文字', () => withReplay(true, async () => {
        const plain = (await (await import('../assets/scripts/battle/views/BattleSceneLoader')).createGeneral('zhang-ning', Faction.Enemy)).maxHp;
        const game = await start(YELLOW_TURBAN);
        for (let i = 0; i < 2; i++) {
            assertProtected(game.ctrl);
            const enemy = game.ctrl.state.enemyGeneral!;
            assert.isTrue(enemy.maxHp < plain * 0.5, `${enemy.maxHp}/${plain}`);
            assert.isFalse(/教學|首戰/.test(game.lines.join('\n')), game.lines.join('\n'));
            assert.isTrue(await game.restart());
        }
    }));

    suite.test('敵軍回合照波次表出兵，但不出教學提示、戰鬥中也沒有教學字樣', () => withReplay(true, async () => {
        const { ctrl } = await start(YELLOW_TURBAN);
        const texts: string[] = [];
        const listener = (p: unknown): void => { texts.push(JSON.stringify(p)); };
        services().event.on(EVENT_NAMES.BattleSkillNotice, listener);
        ctrl.resolvePlayerTurn();
        ctrl.resolveEnemyTurn();
        services().event.off(EVENT_NAMES.BattleSkillNotice, listener);
        assert.isFalse(/教學|首戰|快派兵|同一路擋住/.test(texts.join('')), texts.join(''));
        const guided: string[] = [];
        let asked = -1;
        executeBattleEnemyDeployPhase({
            state: ctrl.state, turn: 2, difficultyBonus: 0, turnManager: { enemyFood: 0 }, protection: { enemyDeployByTurn: [0, 1] },
            enemyAi: { decideDeploy: (_s: unknown, budget: number, count: number) => { asked = count; assert.equals(Number.POSITIVE_INFINITY, budget); return [{ type: 'infantry', lane: 0 }]; } },
            guide: (line: string) => guided.push(line), leakHintedLanes: new Set<number>(),
            isCellMovementBlocked: () => false, spawnEnemyUnit: () => {},
        } as any);
        assert.equals(1, asked);
        assert.equals(0, guided.length);
    }));

    suite.test('單挑：有血量下限、不敗逃，但戰果事件不標成教學', () => withReplay(true, async () => {
        const { ctrl } = await start(YELLOW_TURBAN);
        const events: { tutorial: boolean; fled: boolean }[] = [];
        const listener = (e: { tutorial: boolean; fled: boolean }): void => { events.push(e); };
        services().event.on(EVENT_NAMES.DuelOutcomeApplied, listener);
        (ctrl as any).duelFlow.applyDuelOutcome(Faction.Player, Faction.Player, true, services());
        services().event.off(EVENT_NAMES.DuelOutcomeApplied, listener);
        assert.equals(1, events.length);
        assert.isFalse(events[0].tutorial);
        assert.isFalse(events[0].fled);
        assert.equals(GAME_CONFIG.tutorialDuelHpFloorRatio, (ctrl as any).duelFlow.context.getDuelHpFloorRatio());
    }));

    suite.test('撤掉保護後旗標清掉；單挑戰報與敵軍布陣接同一判定', () => withReplay(true, async () => {
        const { ctrl } = await start(YELLOW_TURBAN);
        ctrl.configureStageProtection(null);
        assert.isFalse(ctrl.protectedRules);
        const view = read('assets/scripts/battle/views/TurnFlowManager.ts');
        assert.equals(2, view.split('const fled = !c.ctrl?.protectedRules;').length - 1, '有血量下限的場次不可寫落荒而逃、兵力折半');
        assert.isTrue(read('assets/scripts/battle/controllers/BattleController.ts').includes('protection: this.stageProtection'));
    }));

    suite.test('代打整場：缺糧最弱編隊也贏', () => withReplay(true, async () => {
        for (const companions of [['cai-yan'], ['huang-yue-ying', 'cai-yan']]) {
            for (let seed = 1; seed <= 4; seed++) {
                const r = await simulateStoryBattle({ seed, lead: 'zhao-yun', companions, tutorial: false, food: 0 });
                assert.equals('player-win', r.result, `${companions}#${seed}`);
                assert.isTrue(r.turns <= 10);
            }
        }
    }));

    suite.test('大廳出戰參數：重打不帶教學與盟軍（邀請保留）；其他關照舊帶盟軍', () => withReplay(true, async () => {
        const session = services().session as any;
        const scene = new LobbyScene() as any;
        const realTake = session.takePendingAlly;
        let taken = 0;
        session.takePendingAlly = () => { taken++; return { generalName: '某將', nationName: '某國', troop: 'infantry', ref: {} }; };
        const params = scene._buildBattleEntryParams(undefined, await loadEncounter(YELLOW_TURBAN));
        assert.isFalse(params.tutorial);
        assert.equals(null, params.teachingSpirit);
        assert.equals(undefined, params.allyAid);
        assert.equals(0, taken);
        const other = scene._buildBattleEntryParams(undefined, await loadEncounter('encounter-001'));
        assert.equals('某將', other.allyAid?.generalName);
        session.takePendingAlly = realTake;
    }));

    suite.test('其他關卡與開關關：不套保護', async () => {
        await withReplay(true, async () => {
            const { ctrl } = await start('encounter-001');
            assert.isFalse(ctrl.protectedRules);
            assert.equals(500, ctrl.state.playerFortressHp);
            assert.isFalse(ctrl.playerFortressAtRisk || ctrl.openingEngineerThreat);
        });
        await withReplay(false, async () => {
            const { ctrl } = await start(YELLOW_TURBAN);
            assert.isFalse(ctrl.protectedRules);
            assert.isTrue(ctrl.state.enemyGeneral!.maxHp > 0 && services().battle.getTurnLimit() !== 10);
        });
    });

    suite.test('極速決戰：保護關一律判勝，其他照推演', () => withReplay(true, async () => {
        const stage = await loadEncounter(YELLOW_TURBAN);
        const weak = { name: '弱', str: 1, int: 1, lea: 1, hp: 1 };
        const strong = { name: '強', str: 100, int: 100, lea: 100, hp: 1000 };
        const on = firstYearStageProtection(stage, services().session.isReworkSave()) !== null;
        assert.isTrue(on);
        assert.equals('player-win', resolveQuickSortie(weak, strong, true, () => 0.9, {}, on).result);
        assert.equals('enemy-win', resolveQuickSortie(weak, strong, true, () => 0.9).result);
    }));

    suite.test('出征前面板：黃巾關軍糧顯示補到 40，其他關照帳本', () => withReplay(true, async () => {
        const session = services().session;
        const foodShown = async (encounterId: string): Promise<string> => {
            const stage = (await loadEncounter(encounterId))!;
            session.setStoryStage(await loadEncounter(YELLOW_TURBAN));
            const controller = new SortieSetupController({
                session, lookup: (key: string, ...args: string[]) => `${key}|${args.join('|')}`,
                stageSortieFood: (food: number) => firstYearSortieFood(food, stage, session.isReworkSave()),
            } as any);
            return controller.getView().texts.sortieSummary.split('|')[2];
        };
        session.setStoryStage(await loadEncounter(YELLOW_TURBAN));
        const bonus = session.getSortieInput('zhao-yun')!.foodBonus ?? 0;
        assert.equals(String(40 + bonus), await foodShown(YELLOW_TURBAN));
        assert.equals(String(bonus), await foodShown('encounter-001'));
    }));

    suite.test('接線：戰場首戰、編制畫面、極速決戰都走同一判定', () => {
        for (const file of ['BattleScene', 'BattleSceneFlow']) assert.isTrue(read(`assets/scripts/battle/views/${file}.ts`).includes('configureStageProtection(services().session.stageProtectionFor(encounter))'), file);
        assert.isTrue(read('assets/scripts/ui/scenes/lobby/LobbySortieSetup.ts').includes('stageSortieFood: (food) => firstYearSortieFood(food, ctx.currentEncounter()'));
        assert.isTrue(read('assets/scripts/ui/scenes/LobbyScene.ts').includes('firstYearStageProtection(encounter, session.isReworkSave()) !== null);'));
    });

    return suite;
}
