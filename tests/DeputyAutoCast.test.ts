// 副將依個性自動施放時機（PROG-2-12597）
import { TestSuite, assert } from './TestRunner';
import { deputyShouldFire, playfulFireTurn, DEPUTY_PLAYFUL_MIN_TURN, DEPUTY_PLAYFUL_MAX_TURN } from '../assets/scripts/battle/shared/DeputyAutoCast';

export function createDeputyAutoCastSuite(): TestSuite {
    const suite = new TestSuite('DeputyAutoCast (副將個性施放時機 PROG-2-12597)');

    suite.test('勇：開戰第 1 回合就放', () => {
        assert.isTrue(deputyShouldFire('Brave', { turn: 1, commanderHpRatio: 1 }, 'k'));
    });
    suite.test('智：第 3 回合起才放，之後一直成立', () => {
        assert.isFalse(deputyShouldFire('Wise', { turn: 2, commanderHpRatio: 1 }, 'k'));
        assert.isTrue(deputyShouldFire('Wise', { turn: 3, commanderHpRatio: 1 }, 'k'));
        assert.isTrue(deputyShouldFire('Wise', { turn: 9, commanderHpRatio: 1 }, 'k'));
    });
    suite.test('忠：主將血量一半以下才放', () => {
        assert.isFalse(deputyShouldFire('Loyal', { turn: 5, commanderHpRatio: 0.51 }, 'k'));
        assert.isTrue(deputyShouldFire('Loyal', { turn: 5, commanderHpRatio: 0.5 }, 'k'));
    });
    suite.test('玩：固定種子算出同一回合（2～6），不同種子可不同，且不依賴亂數', () => {
        const a = playfulFireTurn('zhang-fei:da-qiao:staff');
        assert.equals(a, playfulFireTurn('zhang-fei:da-qiao:staff'));
        assert.isTrue(a >= DEPUTY_PLAYFUL_MIN_TURN && a <= DEPUTY_PLAYFUL_MAX_TURN);
        const turns = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((k) => playfulFireTurn(k)));
        assert.isTrue(turns.size > 1);
        assert.isFalse(deputyShouldFire('Playful', { turn: a - 1, commanderHpRatio: 1 }, 'zhang-fei:da-qiao:staff'));
        assert.isTrue(deputyShouldFire('Playful', { turn: a, commanderHpRatio: 1 }, 'zhang-fei:da-qiao:staff'));
    });
    return suite;
}
