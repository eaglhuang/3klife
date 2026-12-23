/**
 * LordReactionSuggest.test.ts — 武將反應代號唯讀查詢（每條規則一例、資料不足回 null、輸入不被修改）
 */
import { assert, TestSuite } from './TestRunner';
import { suggestLordReaction } from '../assets/scripts/shared/LordReactionSuggest';
import type { LordDeedRecord } from '../assets/scripts/shared/LordDeedsCodec';

function rec(kind: string, result: string, season: number, target = ''): LordDeedRecord {
    return { kind, target, result, season, minute: 0, count: 1, stay: 0, seq: 1 };
}

export function createLordReactionSuggestSuite(): TestSuite {
    const suite = new TestSuite('LordReactionSuggest 反應代號查詢（PROG-2-12773）');

    suite.test('出征勝 → ACT_BATTLE/OUT_WIN', () => {
        assert.equals('ACT_BATTLE/OUT_WIN/P_BOLD', suggestLordReaction('g1', [rec('battle', 'success', 3)], 'P_BOLD'));
    });
    suite.test('出征敗 → ACT_BATTLE/OUT_LOSE', () => {
        assert.equals('ACT_BATTLE/OUT_LOSE/P_CALM', suggestLordReaction('g1', [rec('battle', 'fail', 3)], 'P_CALM'));
    });
    suite.test('比武勝 → ACT_DUEL/OUT_WIN', () => {
        assert.equals('ACT_DUEL/OUT_WIN/P_WITTY', suggestLordReaction('g1', [rec('duel', 'success', 3)], 'P_WITTY'));
    });
    suite.test('比武敗 → ACT_DUEL/OUT_LOSE', () => {
        assert.equals('ACT_DUEL/OUT_LOSE/P_PROUD', suggestLordReaction('g1', [rec('duel', 'fail', 3)], 'P_PROUD'));
    });
    suite.test('比武平 → ACT_DUEL/OUT_DRAW', () => {
        assert.equals('ACT_DUEL/OUT_DRAW/P_BOLD', suggestLordReaction('g1', [rec('duel', 'even', 3)], 'P_BOLD'));
    });
    suite.test('任務完成 → ACT_QUEST/OUT_OK', () => {
        assert.equals('ACT_QUEST/OUT_OK/P_CALM', suggestLordReaction('g1', [rec('task', 'success', 3)], 'P_CALM'));
    });
    suite.test('任務失敗 → ACT_QUEST/OUT_FAIL', () => {
        assert.equals('ACT_QUEST/OUT_FAIL/P_BOLD', suggestLordReaction('g1', [rec('task', 'fail', 3)], 'P_BOLD'));
    });
    suite.test('擢升 → ACT_PROMOTE/OUT_OK', () => {
        assert.equals('ACT_PROMOTE/OUT_OK/P_CALM', suggestLordReaction('g1', [rec('promoted', 'success', 3)], 'P_CALM'));
    });
    suite.test('嘉許 → ACT_PRAISE/OUT_OK', () => {
        assert.equals('ACT_PRAISE/OUT_OK/P_PROUD', suggestLordReaction('g1', [rec('praised', 'success', 3)], 'P_PROUD'));
    });
    suite.test('換上裝備 → ACT_EQUIP/OUT_UPGRADE', () => {
        assert.equals('ACT_EQUIP/OUT_UPGRADE/P_CALM', suggestLordReaction('g1', [rec('equip', 'success', 3)], 'P_CALM'));
    });
    suite.test('足額發薪 → ACT_PAY/OUT_FULL', () => {
        assert.equals('ACT_PAY/OUT_FULL/P_BOLD', suggestLordReaction('g1', [rec('payroll', 'success', 3)], 'P_BOLD'));
    });
    suite.test('技藝突破 → ACT_SKILL_TRAIN/OUT_LEVELUP', () => {
        assert.equals('ACT_SKILL_TRAIN/OUT_LEVELUP/P_WITTY', suggestLordReaction('g1', [rec('practice', 'success', 3)], 'P_WITTY'));
    });
    suite.test('日常練習 → ACT_SKILL_TRAIN/OUT_NORMAL', () => {
        assert.equals('ACT_SKILL_TRAIN/OUT_NORMAL/P_CALM', suggestLordReaction('g1', [rec('practice', 'even', 3)], 'P_CALM'));
    });
    suite.test('打工表現優異 → ACT_PARTTIME/OUT_GREAT', () => {
        assert.equals('ACT_PARTTIME/OUT_GREAT/P_WITTY', suggestLordReaction('g1', [rec('work', 'success', 3)], 'P_WITTY'));
    });
    suite.test('打工表現尋常 → ACT_PARTTIME/OUT_NORMAL 持續 0 季，無時效時仍回傳', () => {
        assert.equals('ACT_PARTTIME/OUT_NORMAL/P_BOLD', suggestLordReaction('g1', [rec('work', 'even', 3)], 'P_BOLD'));
    });
    suite.test('打工失手 → ACT_PARTTIME/OUT_FAIL', () => {
        assert.equals('ACT_PARTTIME/OUT_FAIL/P_PROUD', suggestLordReaction('g1', [rec('work', 'fail', 3)], 'P_PROUD'));
    });
    suite.test('出巡平安 → ACT_PATROL/OUT_OK', () => {
        assert.equals('ACT_PATROL/OUT_OK/P_CALM', suggestLordReaction('g1', [rec('outing', 'success', 3)], 'P_CALM'));
    });
    suite.test('學府結業佳績 → ACT_ACADEMY/OUT_GRAD_HIGH', () => {
        assert.equals('ACT_ACADEMY/OUT_GRAD_HIGH/P_PROUD', suggestLordReaction('g1', [rec('academy', 'success', 3)], 'P_PROUD'));
    });
    suite.test('安撫見效 → ACT_COMFORT/OUT_CALMED', () => {
        assert.equals('ACT_COMFORT/OUT_CALMED/P_BOLD', suggestLordReaction('g1', [rec('comfort', 'success', 3)], 'P_BOLD'));
    });
    suite.test('安撫敷衍 → ACT_COMFORT/OUT_OVERDONE 持續 0 季，無時效時仍回傳', () => {
        assert.equals('ACT_COMFORT/OUT_OVERDONE/P_BOLD', suggestLordReaction('g1', [rec('comfort', 'fail', 3)], 'P_BOLD'));
    });
    suite.test('被略過：距上次 passedOver 1 季 → OUT_SHORT', () => {
        const recent = [rec('passedOver', '', 5), rec('passedOver', '', 4)];
        assert.equals('ACT_IGNORE/OUT_SHORT/P_CALM', suggestLordReaction('g1', recent, 'P_CALM'));
    });
    suite.test('被略過：距上次 passedOver 2 季以上 → OUT_LONG', () => {
        const recent = [rec('passedOver', '', 6), rec('task', 'success', 5), rec('passedOver', '', 4)];
        assert.equals('ACT_IGNORE/OUT_LONG/P_PROUD', suggestLordReaction('g1', recent, 'P_PROUD'));
    });
    suite.test('持續季數：超過 durationSeasons 回 null；未超過仍回傳', () => {
        // 出征勝 P_WITTY 持續 1 季：同季有效、隔一季即過期
        assert.equals('ACT_BATTLE/OUT_WIN/P_WITTY', suggestLordReaction('g1', [rec('battle', 'success', 3)], 'P_WITTY', 3));
        assert.equals(null, suggestLordReaction('g1', [rec('battle', 'success', 3)], 'P_WITTY', 4));
    });

    suite.test('送禮、聽話、卸除、抓放、出巡突發、欠薪一律不回應（不觸發付費、禮包、拒絕）', () => {
        assert.equals(null, suggestLordReaction('g1', [rec('gift', 'success', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('gift', 'fail', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('order', 'success', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('equip', 'fail', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('carry', 'success', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('scolded', 'success', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('visit', '', 3)], 'P_BOLD'));
    });

    suite.test('資料不足回 null：無紀錄、無個性、個性不認得、結果缺或 r、被略過但無上一筆', () => {
        assert.equals(null, suggestLordReaction('g1', [], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('battle', 'success', 3)]));
        assert.equals(null, suggestLordReaction('g1', [rec('battle', 'success', 3)], 'P_CALM_X'));
        assert.equals(null, suggestLordReaction('g1', [rec('battle', 'refused', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('battle', '', 3)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('g1', [rec('passedOver', '', 5)], 'P_BOLD'));
        assert.equals(null, suggestLordReaction('', [rec('battle', 'success', 3)], 'P_BOLD'));
    });

    suite.test('只看最近一筆：最新是送禮則不回頭找更早的出征', () => {
        const recent = [rec('gift', 'success', 5), rec('battle', 'success', 4)];
        assert.equals(null, suggestLordReaction('g1', recent, 'P_BOLD'));
    });

    suite.test('不認得的個性原型鍵（constructor）與不認得的動作不會誤判', () => {
        assert.equals(null, suggestLordReaction('g1', [rec('battle', 'success', 3)], 'constructor'));
        assert.equals(null, suggestLordReaction('g1', [rec('constructor', 'success', 3)], 'P_BOLD'));
    });

    suite.test('輸入不被修改', () => {
        const recent = [rec('passedOver', '', 6), rec('passedOver', '', 4)];
        const snapshot = JSON.stringify(recent);
        suggestLordReaction('g1', recent, 'P_CALM', 6);
        assert.equals(snapshot, JSON.stringify(recent));
    });

    return suite;
}
