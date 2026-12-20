// 副將依個性自動施放時機（PROG-2-12597）
import { TestSuite, assert } from './TestRunner';
import { ultimateCutinGeneralId, stepDeputyAutoCast, deputyShouldFire, playfulFireTurn, DEPUTY_PLAYFUL_MIN_TURN, DEPUTY_PLAYFUL_MAX_TURN } from '../assets/scripts/battle/shared/DeputyAutoCast';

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
    suite.test('施放步驟：時機未到不放；到了各放一次，之後不重放', () => {
        const p = { ultimateDone: false, tacticDone: false };
        let u = 0; let t = 0;
        const hooks = { castUltimate: () => { u += 1; return 'applied' as const; }, castTactic: () => { t += 1; return 'ok' as const; } };
        assert.equals(stepDeputyAutoCast(p, 'Wise', { turn: 2, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.equals(u + t, 0);
        assert.equals(stepDeputyAutoCast(p, 'Wise', { turn: 3, commanderHpRatio: 1 }, 'k', hooks), 2);
        assert.equals(stepDeputyAutoCast(p, 'Wise', { turn: 4, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.equals(`${u},${t}`, '1,1');
    });
    suite.test('施放步驟：同招去重(cooling)或沒目標(retry)時留到之後補放，補到才算一次', () => {
        const p = { ultimateDone: false, tacticDone: false };
        let tacticReplies: Array<'cooling' | 'ok'> = ['cooling', 'ok'];
        let ultReplies: Array<'retry' | 'applied'> = ['retry', 'applied'];
        const hooks = { castUltimate: () => ultReplies.shift() ?? 'applied', castTactic: () => tacticReplies.shift() ?? 'ok' };
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 1, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.isFalse(p.ultimateDone || p.tacticDone);
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks), 2);
        assert.isTrue(p.ultimateDone && p.tacticDone);
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 3, commanderHpRatio: 1 }, 'k', hooks), 0);
        tacticReplies = []; ultReplies = [];
    });
    suite.test('施放步驟：沒有奧義／沒有戰法(none、unavailable)直接算完成，不無限重試', () => {
        const p = { ultimateDone: false, tacticDone: false };
        let calls = 0;
        const hooks = { castUltimate: () => { calls += 1; return 'unavailable' as const; }, castTactic: () => { calls += 1; return 'none' as const; } };
        assert.equals(stepDeputyAutoCast(p, 'Brave', { turn: 1, commanderHpRatio: 1 }, 'k', hooks), 0);
        assert.isTrue(p.ultimateDone && p.tacticDone);
        stepDeputyAutoCast(p, 'Brave', { turn: 2, commanderHpRatio: 1 }, 'k', hooks);
        assert.equals(calls, 2);
    });
    suite.test('副將奧義分鏡：事件帶施放者 id 就播副將的，沒帶才用主將，都沒有回 undefined', () => {
        assert.equals(ultimateCutinGeneralId('dep1', 'main'), 'dep1');
        assert.equals(ultimateCutinGeneralId(undefined, 'main'), 'main');
        assert.equals(ultimateCutinGeneralId('', 'main'), 'main');
        assert.equals(ultimateCutinGeneralId(null, null), undefined);
    });
    suite.test('接線：副將放招事件帶 casterGeneralId、橋接層分鏡用 ultimateCutinGeneralId', () => {
        const fs = require('fs');
        const ctrl = fs.readFileSync('assets/scripts/battle/controllers/BattleController.ts', 'utf8');
        const bridge = fs.readFileSync('assets/scripts/battle/views/BattleUIBridge.ts', 'utf8');
        assert.contains(ctrl, 'casterGeneralId: entry.id');
        assert.contains(bridge, 'ultimateCutinGeneralId(data.casterGeneralId');
    });
    return suite;
}
