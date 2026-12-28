/**
 * 「沒兵又派不出兵」時玩家一定要能結束回合（總PM 0520）。無介面：真的 BattleController＋TurnFlowManager。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { TroopType } from '../assets/scripts/shared/CommonEnums';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EngineLikeClock as FakeClock } from './helpers/engineLikeClock';
import { setMatchDeployCost } from '../assets/scripts/core/systems/BasicTroopRules';
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');

interface Setup { food?: number; troops?: number; sortieRow?: 'enemy' | 'rock'; defense?: boolean; auto?: boolean; }

function setup(o: Setup = {}) {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 100000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const state = ctrl.state as any;
    if (o.defense) state.siegeDefender = Faction.Player;
    ctrl.configureSortie({ commandCapacity: 9000, cityTroops: o.troops ?? 9000, stageSortieCap: 9000, food: o.food ?? 0 });
    if (o.troops === 0) (ctrl as any).sortie.poolCurrent = 0;   // 開場有保底一隊，軍勢不足是打到後面用光
    if (o.defense) ctrl.grantDefenseGuardInfantry();
    if (o.sortieRow === 'enemy') for (let lane = 0; lane < 5; lane++) state.getCell(lane, 0).occupantId = `enemy-${lane}`;
    if (o.sortieRow === 'rock') {
        const original = state.getTileEffect.bind(state);
        state.getTileEffect = (lane: number, depth: number) => depth === 0 ? { id: `r${lane}`, lane, depth, state: 'hazard-rock', blocksMovement: true } : original(lane, depth);
    }
    const clock = new FakeClock();
    const ctx: any = { ctrl, isAdvancingTurn: false, isDuelPanelActive: false, isDrainingCombatVisual: false };
    const bridge = { isAutoPlayActive: !!o.auto, refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {} };
    const flow = new TurnFlowManager(ctx, clock.scene as any, bridge as any);
    const endTurnAdvances = (): boolean => {
        const before = services().battle.getSnapshot().turn;
        flow.onManualEndTurn();
        clock.advance(60);
        return services().battle.getSnapshot().turn === before + 1;
    };
    const canDeployAny = (): boolean => [TroopType.Infantry, TroopType.Cavalry, TroopType.Shield, TroopType.Archer]
        .some((t) => ctrl.deployTroop(t, 1) !== null);
    const sendGeneral = (): boolean => ctrl.startGeneralDuel() === 'ok' && !!ctrl.placeGeneralOnBoard(2, 0);
    const autoEndTurn = (): void => {
        const before = services().battle.getSnapshot().turn;
        flow.onEndTurn();   // 代打走自動流程，不經手動鈕
        clock.advance(60);
        assert.isTrue(services().battle.getSnapshot().turn > before, '代打沒有推進');
    };
    return { ctrl, autoEndTurn, endTurnAdvances, canDeployAny, sendGeneral };
}

export function createEndTurnAlwaysPossibleSuite(): TestSuite {
    const suite = new TestSuite('EndTurnAlwaysPossible (派不出兵也要能結束回合)');
    const WAY = '沒有任何方法能讓回合前進';

    for (const [name, o] of [['糧不足', { food: 0 }], ['軍勢不足', { food: 9000, troops: 0 }]] as const) {
        suite.test(`${name}、主將未出陣：直接按被擋；按「出陣」後能結束回合`, () => {
            const t = setup(o);
            assert.isFalse(t.canDeployAny(), '任何兵種都派不出');
            assert.isFalse(t.endTurnAdvances(), '直接按結束回合被擋（現行設計）');
            assert.isTrue(t.sendGeneral(), '主將可出陣');
            assert.isTrue(t.endTurnAdvances(), WAY);
        });
    }

    suite.test('出陣取消後再出陣：仍能結束回合', () => {
        const t = setup();
        assert.equals('ok', t.ctrl.startGeneralDuel());
        t.ctrl.cancelGeneralDuelPlacement();
        assert.isTrue(t.sendGeneral());
        assert.isTrue(t.endTurnAdvances(), WAY);
    });

    suite.test('代打中：沒兵也照樣推進', () => {
        const t = setup({ auto: true });
        t.autoEndTurn();
    });

    for (const [name, deployCost] of [['有鄉勇卡', true], ['沒有鄉勇卡', false]] as const) {
        suite.test(`糧只夠鄉勇、${name}：派兵判斷與卡面一致`, () => {
            services().initialize();
            const ctrl = new BattleController();
            const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 1000, str: 80, int: 80, lea: 80 });
            ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
            ctrl.applyBasicTroopRules({ deployCost, leadStats: false });
            // 鄉勇糧耗：新成本 1、舊成本 5；一般兵種最少 4、舊成本 10
            ctrl.configureSortie({ commandCapacity: 9000, cityTroops: 9000, stageSortieCap: 9000, food: deployCost ? 2 : 6 });
            try {
                assert.equals(deployCost, ctrl.hasMilitiaCard);
                assert.equals(deployCost, ctrl.canAnyPlayerDeployNow());
                assert.equals(null, ctrl.deployTroop(TroopType.Infantry, 0), '一般兵種付不起');
                if (deployCost) assert.isTrue(ctrl.tryDeployTroop(TroopType.Infantry, 1, undefined, { militia: true }).ok);
            } finally { setMatchDeployCost(null); }
        });
    }

    suite.test('主將陣亡：戰鬥直接分出勝負，不會停在回合', () => {
        const t = setup();
        t.ctrl.state.playerGeneral!.currentHp = 0;
        t.endTurnAdvances();
        const { resolveBattleVictory } = require('../assets/scripts/battle/runtime/BattleVictoryResolver');
        assert.equals('enemy-win', resolveBattleVictory(t.ctrl.state));
    });

    suite.test('守城戰、糧不足、前排有空格：按「出陣」後能結束回合', () => {
        const t = setup({ defense: true });
        assert.isTrue(t.sendGeneral(), '主將可出陣');
        assert.isTrue(t.endTurnAdvances(), WAY);
    });

    for (const [name, o] of [
        ['出兵格全被敵軍占住', { sortieRow: 'enemy' }],
        ['出兵格全是阻擋地形', { sortieRow: 'rock' }],
        ['守城戰、出兵格全被敵軍占住', { sortieRow: 'enemy', defense: true }],
    ] as const) {
        suite.test(`${name}、場上沒兵：手動要能結束回合`, () => {
            const t = setup(o);
            assert.isFalse(t.canDeployAny(), '派不出兵');
            assert.isFalse(t.sendGeneral(), '主將也出不了');
            assert.isTrue(t.endTurnAdvances(), WAY);
        });
    }
    return suite;
}
