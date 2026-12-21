/**
 * OutingParty.test.ts — 出巡組隊（PROG-2-12591）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    canForesee, completionsToNextTier, formParty, maxPartySize, optionCount, specialtyCards, type PartyMember,
} from '../assets/scripts/core/outing/OutingParty';

const m = (name: string, int: number, card?: string): PartyMember => ({ name, int, specialtyCardId: card });

export function createOutingPartySuite(): TestSuite {
    const suite = new TestSuite('OutingParty (出巡組隊)');

    suite.test('門檻：<5 次 1 人、5～14 次 2 人、>=15 次 3 人', () => {
        assert.equals(1, maxPartySize(0));
        assert.equals(1, maxPartySize(4));
        assert.equals(2, maxPartySize(5));
        assert.equals(2, maxPartySize(14));
        assert.equals(3, maxPartySize(15));
        assert.equals(3, maxPartySize(99));
    });

    suite.test('編隊超過上限截掉，至少 1 人', () => {
        const ms = [m('a', 50), m('b', 50), m('c', 50)];
        assert.equals(1, formParty(ms, 0).length);
        assert.equals(2, formParty(ms, 5).length);
        assert.equals(3, formParty(ms, 15).length);
    });

    suite.test('選項數 = 人數+2，上限 5', () => {
        assert.equals(3, optionCount(1));
        assert.equals(4, optionCount(2));
        assert.equals(5, optionCount(3));
        assert.equals(5, optionCount(5));
    });

    suite.test('專長卡每人最多 1 張、沒有就略過', () => {
        assert.equals('c1,c2', specialtyCards([m('a', 1, 'c1'), m('b', 1), m('c', 1, 'c2')]).join(','));
    });

    suite.test('看穿：隊上最高智力 >= 80', () => {
        assert.isTrue(canForesee([m('a', 40), m('b', 85)]));
        assert.isFalse(canForesee([m('a', 40), m('b', 79)]));
        assert.isTrue(canForesee([m('a', 60)], 60));
    });

    suite.test('距離下一門檻', () => {
        assert.equals(5, completionsToNextTier(0));
        assert.equals(1, completionsToNextTier(4));
        assert.equals(10, completionsToNextTier(5));
        assert.equals(0, completionsToNextTier(15));
    });

    return suite;
}
