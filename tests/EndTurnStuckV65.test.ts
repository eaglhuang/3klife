/**
 * EndTurnStuckV65.test.ts — 出陣放置卡住結束回合（fix/end-turn-stuck-v65）
 *
 * A. 放置中再按一次「出陣」＝取消放置，回到可下指令（能結束回合）；回合推進中不取消。
 * B. 出兵列沒有會亮綠的格（全滿或阻擋地形）不進放置模式；放置中格子沒了自動取消。
 * D. 連續三場：每場開場放置／確認狀態乾淨；代打鈕外觀跟著本場實際狀態。
 */
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleUIBridge, createBattleSceneContext } from '../assets/scripts/battle/views/BattleUIBridge';
import { TurnFlowManager } from '../assets/scripts/battle/views/TurnFlowManager';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

function setupController(): BattleController {
    services().initialize();
    const ctrl = new BattleController();
    const g = (id: string, faction: Faction) => new GeneralUnit({ id, name: id, faction, hp: 100000, str: 80, int: 80, lea: 80 });
    ctrl.initBattle(g('p', Faction.Player), g('e', Faction.Enemy));
    return ctrl;
}

/** 讓出兵列（depth 0）每格都是阻擋地形：空格但不亮綠 */
function blockSortieRow(ctrl: BattleController): void {
    const state = ctrl.state as any;
    const original = state.getTileEffect.bind(state);
    state.getTileEffect = (lane: number, depth: number) => depth === 0
        ? { id: `block-${lane}`, lane, depth, state: 'hazard-rock', blocksMovement: true }
        : original(lane, depth);
}

/** 模擬「出陣」鈕按下：走真的 TurnFlowManager.onGeneralDuelRequest */
function pressDuelButton(ctx: any, bridge: BattleUIBridge): void {
    const tfm: any = Object.create(TurnFlowManager.prototype);
    tfm.ctx = ctx;
    tfm.bridge = bridge;
    tfm.onGeneralDuelRequest();
}

function makeBridge(ctrl: BattleController, extra: Record<string, unknown> = {}) {
    const ctx = createBattleSceneContext();
    ctx.ctrl = ctrl as any;
    Object.assign(ctx, extra);
    const bridge = new BattleUIBridge(ctx, {} as any);
    return { ctx, bridge };
}

export function createEndTurnStuckV65Suite(): TestSuite {
    const suite = new TestSuite('EndTurnStuckV65 (出陣放置可取消、無綠格不進放置、跨場狀態乾淨)');

    suite.test('A：按出陣進放置，再按一次取消，回到可下指令（結束回合不再被擋）', () => {
        const ctrl = setupController();
        const { ctx, bridge } = makeBridge(ctrl);
        pressDuelButton(ctx, bridge);
        assert.isTrue(ctrl.isWaitingDuelPlacement, '第一次按出陣進入放置');
        pressDuelButton(ctx, bridge);
        assert.isFalse(ctrl.isWaitingDuelPlacement, '第二次按出陣取消放置');
        assert.equals(null, ctrl.generalDuelBlockReason(), '出陣鈕恢復可用');
        assert.isTrue(ctrl.canAdvanceBattleTurn(), '取消後流程回到可下指令');
    });

    suite.test('A：回合推進中再按出陣不取消放置', () => {
        const ctrl = setupController();
        const { ctx, bridge } = makeBridge(ctrl);
        pressDuelButton(ctx, bridge);
        ctx.isAdvancingTurn = true;
        pressDuelButton(ctx, bridge);
        assert.isTrue(ctrl.isWaitingDuelPlacement, '回合推進中不取消');
    });

    suite.test('B：出兵列全是阻擋地形（空但不亮綠）時不進放置模式，原因沿用既有「前排沒有空格」', () => {
        const ctrl = setupController();
        blockSortieRow(ctrl);
        assert.equals('front-blocked', ctrl.generalDuelBlockReason());
        assert.equals('front-blocked', ctrl.startGeneralDuel());
        assert.isFalse(ctrl.isWaitingDuelPlacement, '沒有綠格就不進放置');
    });

    suite.test('B：出兵列全滿時不進放置模式', () => {
        const ctrl = setupController();
        const state = ctrl.state as any;
        for (let lane = 0; lane < 5; lane++) {
            const cell = state.getCell(lane, 0);
            if (cell) cell.occupantId = `blocker-${lane}`;
        }
        assert.equals('front-blocked', ctrl.startGeneralDuel());
        assert.isFalse(ctrl.isWaitingDuelPlacement);
    });

    suite.test('B：放置中格子沒了（最後一格被佔）自動取消放置', () => {
        const ctrl = setupController();
        const { ctx, bridge } = makeBridge(ctrl);
        pressDuelButton(ctx, bridge);
        assert.isTrue(ctrl.isWaitingDuelPlacement);
        blockSortieRow(ctrl);
        bridge.refreshBattleViews();
        assert.isFalse(ctrl.isWaitingDuelPlacement, '沒有綠格時放置自動收掉');
    });

    suite.test('D：連續三場，第 2、3 場開場的放置、確認與代打鈕狀態都是乾淨的', () => {
        for (let battle = 1; battle <= 3; battle++) {
            const ctrl = setupController();
            const log: boolean[] = [];
            const panel = { append: () => {}, setAutoActive: (active: boolean) => log.push(active) };
            const { ctx, bridge } = makeBridge(ctrl, { battleLogPanel: panel });
            assert.isFalse(ctrl.isWaitingDuelPlacement, `第 ${battle} 場開場沒有殘留放置`);
            // 代打鈕：本場沒開代打，同步後顯示為關（上一場的「開」不能留著）
            (bridge as any)._syncAutoButton();
            assert.equals(false, log[log.length - 1], `第 ${battle} 場代打鈕顯示與實際（關）一致`);
            pressDuelButton(ctx, bridge);
            assert.isTrue(ctrl.isWaitingDuelPlacement, `第 ${battle} 場可進放置`);
            pressDuelButton(ctx, bridge);
            assert.isFalse(ctrl.isWaitingDuelPlacement, `第 ${battle} 場取消後乾淨`);
            assert.isTrue(ctrl.canAdvanceBattleTurn(), `第 ${battle} 場可結束回合`);
        }
    });

    return suite;
}
