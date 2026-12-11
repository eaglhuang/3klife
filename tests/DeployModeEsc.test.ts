// @spec-source → PROG-2-10927（出陣放置模式按 Esc 離開；沿用 PROG-2-9712 的 cancelGeneralDuelPlacement）
/**
 * DeployModeEsc.test.ts — 出陣放置模式（按「出陣」後等玩家點綠格）可用 Esc 離開
 *
 * 行為面：controller 取消放置後回到可下指令、出陣鈕可再次使用。
 * 橋接面：BattleUIBridge 的 Esc 取消後會刷新出陣鈕鎖定（refreshTacticSummary）並收掉放置提示；回合推進中不處理。
 */
import { KeyCode } from 'cc';
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleUIBridge, createBattleSceneContext } from '../assets/scripts/battle/views/BattleUIBridge';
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

export function createDeployModeEscSuite(): TestSuite {
    const suite = new TestSuite('DeployModeEsc (出陣放置模式按 Esc 離開 PROG-2-10927)');

    suite.test('放置模式中取消：回到可下指令、不再等待選格，出陣鈕可再次按', () => {
        const ctrl = setupController();
        assert.equals('ok', ctrl.startGeneralDuel());
        assert.isTrue(ctrl.isWaitingDuelPlacement, '按出陣後進入放置模式');
        ctrl.cancelGeneralDuelPlacement();
        assert.isFalse(ctrl.isWaitingDuelPlacement, 'Esc 取消後不再等待選格');
        assert.equals(null, ctrl.generalDuelBlockReason(), '出陣鈕恢復可用');
        assert.equals('ok', ctrl.startGeneralDuel(), '可以重新進入放置模式');
    });

    suite.test('取消放置不會讓主將出陣：playerGeneralUnitId 維持空', () => {
        const ctrl = setupController();
        ctrl.startGeneralDuel();
        ctrl.cancelGeneralDuelPlacement();
        assert.equals(null, ctrl.playerGeneralUnitId ?? null);
    });

    suite.test('BattleUIBridge：Esc 取消放置後依序刷新出陣鈕鎖定與放置提示（cancel → refresh → hint）；回合推進中不取消', () => {
        services().initialize();
        const order: string[] = [];
        const fakeCtrl = {
            isWaitingDuelPlacement: true,
            cancelGeneralDuelPlacement() { this.isWaitingDuelPlacement = false; order.push('cancel'); },
        };
        const ctx = createBattleSceneContext();
        ctx.ctrl = fakeCtrl as any;
        const bridge = new BattleUIBridge(ctx, {} as any);
        const b = bridge as any;
        b.refreshTacticSummary = () => { order.push('refresh'); };
        b.syncDeployModeHint = () => { order.push('hint'); };
        b._onGlobalKeyUp({ keyCode: KeyCode.ESCAPE } as any);
        assert.equals('cancel,refresh,hint', order.join(','), 'Esc 取消後必須刷新出陣鈕鎖定，否則鈕會卡在鎖定');
        assert.isFalse(fakeCtrl.isWaitingDuelPlacement);
        // 回合推進中：Esc 不取消放置
        order.length = 0;
        fakeCtrl.isWaitingDuelPlacement = true;
        ctx.isAdvancingTurn = true;
        b._onGlobalKeyUp({ keyCode: KeyCode.ESCAPE } as any);
        assert.equals('', order.join(','), '回合推進中不處理');
        assert.isTrue(fakeCtrl.isWaitingDuelPlacement, '回合推進中不取消放置');
    });

    return suite;
}
