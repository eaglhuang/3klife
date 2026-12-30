/**
 * 戰法按鈕不能用時，按下要看到原因 toast（PROG-2-11960）
 *
 * 補的缺口：流程不在規劃階段（敵方行動、結算中）時點戰法，原本會落到「沒有目標／發動失敗」，原因講錯；
 * 要點敵軍的招式在場上沒有敵軍時，原本進了選目標才發現點不到人；戰法槽空時與計謀點不足共用同一句。
 * 不改任何規則與數值，只補提示。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { BattleController } from '../assets/scripts/battle/controllers/BattleController';
import { BattleSkillTargetingFlow } from '../assets/scripts/battle/views/BattleSkillTargetingFlow';
import { Faction } from '../assets/scripts/core/config/Constants';
import { GeneralUnit, type GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { SkillSourceType } from '../assets/scripts/shared/SkillRuntimeContract';

function general(id: string, faction: Faction): GeneralUnit {
    return new GeneralUnit({
        id, name: id, faction, hp: 1000, maxSp: 100, initialSp: 100, str: 80, int: 80, lea: 60,
        skillId: 'zhou-yu-inferno', battlePrimarySkillId: 'zhou-yu-inferno',
    } as unknown as GeneralConfig);
}

function setup(): { ctrl: BattleController; toasts: string[]; flow: BattleSkillTargetingFlow } {
    services().initialize();
    const ctrl = new BattleController();
    ctrl.initBattle(general('p', Faction.Player), general('e', Faction.Enemy));
    ctrl.state.playerGeneral!.currentSp = ctrl.state.playerGeneral!.maxSp;
    const toasts: string[] = [];
    const flow = new BattleSkillTargetingFlow({
        getCtrl: () => ctrl,
        clearBoardSkillPreview: () => undefined,
        setBoardSkillPreviewCells: () => undefined,
        showToast: (msg) => { toasts.push(msg); },
        appendBattleLog: () => undefined,
        raycastBoardCell: () => null,
        refreshBattleViews: () => undefined,
    });
    return { ctrl, toasts, flow };
}

const root = path.join(__dirname, '..');
const read = (rel: string): string => fs.readFileSync(path.join(root, rel), 'utf8');

export function createTacticDisabledFeedbackSuite(): TestSuite {
    const suite = new TestSuite('TacticDisabledFeedback (戰法不能用要講原因 PROG-2-11960)');

    suite.test('流程鎖定（回合結算中）：點戰法 toast 流程鎖定原因，不進選目標', () => {
        const { ctrl, toasts, flow } = setup();
        (ctrl as unknown as { flowStateMachine: { beginTurnResolution(): boolean } }).flowStateMachine.beginTurnResolution();
        assert.isFalse(ctrl.canUsePlayerSkills(), '前置：結算中不能放招');
        flow.beginPlayerSkillFlow('zhou-yu-inferno', SkillSourceType.SeedTactic, '戰法');
        assert.equals(1, toasts.length);
        // 單元測試不載語系檔，i18n.t 回傳鍵名
        assert.isTrue(toasts[0].includes('ui.battle.skill.flow_locked'), toasts[0]);
        assert.isFalse(flow.isPending, '不應進入選目標');
    });

    suite.test('流程鎖定時不會出現「發動失敗／沒有目標」的錯誤原因', () => {
        const { ctrl, toasts, flow } = setup();
        (ctrl as unknown as { flowStateMachine: { beginTurnResolution(): boolean } }).flowStateMachine.beginTurnResolution();
        flow.beginPlayerSkillFlow('zhou-yu-inferno', SkillSourceType.Ultimate, '奧義');
        assert.isFalse(toasts.some((t) => t.includes('cast_failed')), toasts.join('|'));
    });

    suite.test('原始碼：onTactics 把「沒配置戰法」與「計謀點不足」分成兩句', () => {
        const src = read('assets/scripts/battle/views/TurnFlowManager.ts');
        assert.isTrue(src.includes("'battle.toast.tactic_not_set'"), '缺沒配置戰法提示');
        assert.isTrue(src.includes('tacticReasonText(TACTIC_REASON_NO_POINTS)'), '計謀點不足沒走四語鍵');
    });

    suite.test('原始碼：要點敵軍的招式沒有敵軍時先說原因再返回', () => {
        const src = read('assets/scripts/battle/views/BattleSkillTargetingFlow.ts');
        assert.isTrue(/_requiresEnemyUnitTarget\(targetMode\) && !hasEnemyOnBoard/.test(src), '沒有敵軍檢查');
    });

    suite.test('四語都有新增的提示字串，ja 為真日文，流程鎖定保留 {0}', () => {
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const json = JSON.parse(read(`assets/resources/i18n/${locale}.json`)) as Record<string, string>;
            const locked = json['ui.battle.skill.flow_locked'];
            const notSet = json['battle.toast.tactic_not_set'];
            assert.isTrue(typeof locked === 'string' && locked.includes('{0}'), `${locale} flow_locked`);
            assert.isTrue(typeof notSet === 'string' && notSet.length > 0, `${locale} tactic_not_set`);
            if (locale === 'ja') assert.isTrue(/[\u3040-\u30ff]/.test(locked + notSet), 'ja 需含假名');
        }
    });

    return suite;
}
