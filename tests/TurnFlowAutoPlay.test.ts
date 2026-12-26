// @spec-source → PROG-2-9712（線上一年試玩：開場那場自動代打不會自己結束回合，要補按 45 次）
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { EngineLikeClock as FakeClock } from './helpers/engineLikeClock';
// Cocos view 模組使用 CLI register-cc-test-stub；不將整個 Editor UI 型別樹引入 headless tsconfig。
const { TurnFlowManager } = require('../assets/scripts/battle/views/TurnFlowManager');


function setup(): { ctrl: BattleController; ctx: any; clock: InstanceType<typeof FakeClock>; flow: any; turn: () => number } {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 100000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    const clock = new FakeClock();
    const ctx: any = { ctrl, isAdvancingTurn: false, isDuelPanelActive: false, isDrainingCombatVisual: false, deployRuntime: { showToast() {} } };
    const bridge = {
        isAutoPlayActive: true,
        refreshBattleViews() {}, hideEnemyThinkingPanel() {}, showEnemyThinkingPanel() {}, playTurnBanner() {},
        resolveDuelPresentation: async () => 'ongoing',
    };
    const flow = new TurnFlowManager(ctx, clock.scene as any, bridge as any);
    return { ctrl, ctx, clock, flow, turn: () => services().battle.getSnapshot().turn };
}

export function createTurnFlowAutoPlaySuite(): TestSuite {
    const suite = new TestSuite('TurnFlowAutoPlay (自動代打不斷線 PROG-2-9712)');

    suite.test('結束回合靜默早退（流程停在選格出陣）時，自動代打會代放主將並繼續推進', () => {
        const { ctrl, clock, flow, turn } = setup();
        assert.equals('ok', ctrl.startGeneralDuel());
        assert.isTrue(ctrl.isWaitingDuelPlacement);
        const before = turn();
        flow.scheduleAutoPlayEndTurn();
        clock.advance(120);
        assert.isFalse(ctrl.isWaitingDuelPlacement, '不再等玩家點格子');
        assert.isDefined(ctrl.playerGeneralUnitId ?? undefined, '主將已代為出陣');
        assert.isTrue(turn() >= before + 2, `回合有自己推進（${before} → ${turn()}）`);
    });

    suite.test('流程不在可下指令狀態、onEndTurn 早退時不會斷線：恢復後自動代打接著推進', () => {
        const { ctrl, ctx, clock, flow, turn } = setup();
        const before = turn();
        ctx.isAdvancingTurn = false;
        const sm = (ctrl as any).flowStateMachine;
        const original = sm.canAdvanceTurn.bind(sm);
        let locked = true;
        sm.canAdvanceTurn = () => !locked && original();
        flow.scheduleAutoPlayEndTurn();
        clock.advance(5);
        assert.equals(before, turn(), '鎖住期間不推進');
        locked = false;
        clock.advance(60);
        assert.isTrue(turn() > before, '解鎖後自動代打仍在排程並推進');
    });

    suite.test('奧義特寫播放中，自動代打不按結束回合；播完才接著推進', () => {
        const { ctx, clock, flow, turn } = setup();
        const before = turn();
        ctx.isUltCutinActive = true;
        flow.scheduleAutoPlayEndTurn();
        clock.advance(10);
        assert.isFalse(ctx.isAdvancingTurn, '特寫中不按結束回合');
        assert.equals(before, turn(), '特寫中不推進');
        ctx.isUltCutinActive = false;
        clock.advance(10);
        assert.isTrue(turn() > before, '特寫收掉後照常推進');
    });

    suite.test('敵將發起單挑：自動代打照評估代為決定，不等玩家點選', async () => {
        const { ctx, clock, flow } = setup();
        let decided: boolean | null = null;
        flow._onPlayerDuelDecision = async (accepted: boolean) => { decided = accepted; ctx.isDuelPanelActive = false; };
        flow._showDuelChallengePanel();
        assert.isTrue(ctx.isDuelPanelActive, '決定前仍擋住回合推進');
        clock.advance(5);
        assert.isTrue(decided !== null, '已代為接受或拒絕');
        assert.isFalse(ctx.isDuelPanelActive);
    });

    suite.test('自動代打單挑只看畫面勝算：舊分數說接也會拒絕，勝算高才接（PROG-2-11132）', () => {
        for (const [odds, expected] of [[0.5, false], [0.6, true]] as const) {
            const { ctrl, clock, flow } = setup();
            ctrl.estimateDuelOdds = () => odds;
            ctrl.evaluateDuelAcceptance = () => ({ accepted: !expected, score: expected ? 0 : 1, defenderFaction: Faction.Player });
            let decided: boolean | null = null;
            flow._onPlayerDuelDecision = async (accepted: boolean) => { decided = accepted; };
            flow._showDuelChallengePanel();
            clock.advance(5);
            assert.equals(expected, decided);
        }
    });

    return suite;
}
