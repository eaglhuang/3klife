/**
 * EndTurnDeployGate.test.ts — 一般戰「結束回合」部署閘門
 * 場上沒有存活我方單位時擋下並提示請先部署；已有存活我方單位（含武將）照常推進。
 */
import { TestSuite, assert } from './TestRunner';
import { endTurnNeedsDeploy } from '../assets/scripts/battle/shared/EndTurnDeployGate';
import { readFileSync } from 'fs';
import { join } from 'path';

type F = 'player' | 'enemy';

export function createEndTurnDeployGateSuite(): TestSuite {
    const suite = new TestSuite('EndTurnDeployGate (結束回合需先部署)');

    suite.test('場上沒有任何單位：擋下（需先部署）', () => {
        assert.isTrue(endTurnNeedsDeploy<F>([], 'player'));
    });

    suite.test('只有敵方單位：擋下，敵方不算我方部署', () => {
        assert.isTrue(endTurnNeedsDeploy<F>([{ faction: 'enemy', currentHp: 100 }], 'player'));
    });

    suite.test('我方單位已全滅（血量 0）：擋下', () => {
        assert.isTrue(endTurnNeedsDeploy<F>([{ faction: 'player', currentHp: 0 }, { faction: 'enemy', currentHp: 50 }], 'player'));
    });

    suite.test('已部署一名存活我方單位：放行（行為不變）', () => {
        assert.isFalse(endTurnNeedsDeploy<F>([{ faction: 'player', currentHp: 1 }], 'player'));
        assert.isFalse(endTurnNeedsDeploy<F>([{ faction: 'enemy', currentHp: 9 }, { faction: 'player', currentHp: 30 }], 'player'));
    });

    suite.test('接受任何可迭代來源（Map.values()）', () => {
        const units = new Map<string, { faction: F; currentHp: number }>([['u1', { faction: 'player', currentHp: 5 }]]);
        assert.isFalse(endTurnNeedsDeploy<F>(units.values(), 'player'));
    });

    suite.test('TurnFlowManager 在自動代打與閘門之間接上提示，且提示走 i18n 鍵', () => {
        const src = readFileSync(join(__dirname, '../assets/scripts/battle/views/TurnFlowManager.ts'), 'utf8');
        assert.contains(src, 'endTurnNeedsDeploy(units.values(), Faction.Player)');
        assert.contains(src, "services().i18n.t('ui.battle.end_turn.need_deploy')");
        assert.contains(src, '!this.bridge.isAutoPlayActive && units');
    });

    suite.test('四語系都有 ui.battle.end_turn.need_deploy 且非空', () => {
        for (const lang of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(readFileSync(join(__dirname, `../assets/resources/i18n/${lang}.json`), 'utf8'));
            const text = dict['ui.battle.end_turn.need_deploy'];
            assert.isTrue(typeof text === 'string' && text.trim().length > 0, `${lang} 缺少提示`);
        }
    });

    return suite;
}
