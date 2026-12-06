// @spec-source → PROG-2-10927（出陣放置模式按 Esc 離開；沿用 PROG-2-9712 的 cancelGeneralDuelPlacement）
/**
 * DeployModeEsc.test.ts — 出陣放置模式（按「出陣」後等玩家點綠格）可用 Esc 離開
 *
 * 行為面：controller 取消放置後回到可下指令、出陣鈕可再次使用。
 * 結構面：BattleUIBridge 的 Esc 處理先讓技能選目標優先，放置模式的取消有保護條件（回合推進／單挑演出／cut-in）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { GeneralUnit } from '../assets/scripts/core/models/GeneralUnit';
import { Faction } from '../assets/scripts/core/config/Constants';
import { services } from '../assets/scripts/core/managers/ServiceLoader';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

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

    suite.test('BattleUIBridge：Esc 先讓技能選目標優先；放置模式取消有回合推進／單挑演出／cut-in 保護', () => {
        const src = read('assets/scripts/battle/views/BattleUIBridge.ts');
        const keyUp = src.slice(src.indexOf('private _onGlobalKeyUp'), src.indexOf('private _onGlobalKeyUp') + 500);
        assert.isTrue(keyUp.includes('if (ev.keyCode !== KeyCode.ESCAPE) return;'));
        const skillIdx = keyUp.indexOf('skillTargetingFlow?.isPending');
        const deployIdx = keyUp.indexOf('_cancelDeployModeByEsc()');
        assert.isTrue(skillIdx > 0 && deployIdx > skillIdx, '技能選目標的 Esc 先處理並 return');
        const fn = src.slice(src.indexOf('private _cancelDeployModeByEsc'), src.indexOf('private _cancelDeployModeByEsc') + 600);
        assert.isTrue(fn.includes('if (isUltCutinPlaying()) return;'));
        assert.isTrue(fn.includes('!c.ctrl?.isWaitingDuelPlacement || c.isAdvancingTurn || c.isDuelPanelActive'));
        assert.isTrue(fn.includes('c.ctrl.cancelGeneralDuelPlacement();'));
        assert.isTrue(fn.includes('this.syncDeployModeHint();'), '取消後收掉常駐提示與綠格脈動');
    });

    return suite;
}
