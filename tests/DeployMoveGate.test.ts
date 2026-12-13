// @spec-source → 使用者 2026-12-03 裁決（PROG-2-10674）：敵兵先在第一排落下、演完再走；不改規則
/**
 * DeployMoveGate.test.ts — 出兵演出閘門：演出未完成前移動排隊，落下後依序播放，逾時保底。
 */
import { DeployMoveGate } from '../assets/scripts/battle/shared/DeployMoveGate';
import { TestSuite, assert } from './TestRunner';

interface FakeTimer { fn: () => void; ms: number; cancelled: boolean }

function harness(maxWaitMs = 1500) {
    const timers: FakeTimer[] = [];
    const gate = new DeployMoveGate(
        (fn, ms) => { const t: FakeTimer = { fn, ms, cancelled: false }; timers.push(t); return t; },
        (t) => { (t as FakeTimer).cancelled = true; },
        maxWaitMs,
    );
    return { gate, timers };
}

export function createDeployMoveGateSuite(): TestSuite {
    const suite = new TestSuite('DeployMoveGate (出兵演出閘門 PROG-2-10674)');

    suite.test('未開閘：移動不排隊，cellOf 為 null', () => {
        const { gate } = harness();
        assert.equals(gate.isOpen('u1'), false);
        assert.equals(gate.cellOf('u1'), null);
        assert.equals(gate.enqueue('u1', () => {}), false);
    });

    suite.test('開閘後節點釘在出兵格，移動排隊且演出完成前不執行', () => {
        const { gate } = harness();
        gate.open('u1', { lane: 2, depth: 7 });
        const played: string[] = [];
        assert.isTrue(gate.enqueue('u1', () => played.push('7->6')));
        assert.isTrue(gate.enqueue('u1', () => played.push('6->5')));
        assert.equals(gate.cellOf('u1')?.depth, 7);
        assert.equals(played.length, 0);
    });

    suite.test('演出完成（close）後依事件順序播放排隊的移動並關閘', () => {
        const { gate } = harness();
        gate.open('u1', { lane: 2, depth: 7 });
        const played: string[] = [];
        gate.enqueue('u1', () => played.push('7->6'));
        gate.enqueue('u1', () => played.push('6->5'));
        gate.close('u1');
        assert.equals(played.join(','), '7->6,6->5');
        assert.equals(gate.isOpen('u1'), false);
        assert.equals(gate.enqueue('u1', () => played.push('late')), false);
    });

    suite.test('逾時保底：演出遲遲不完成也會在 maxWaitMs 後放行移動', () => {
        const { gate, timers } = harness(1500);
        gate.open('u1', { lane: 0, depth: 7 });
        const played: string[] = [];
        gate.enqueue('u1', () => played.push('step'));
        assert.equals(timers.length, 1);
        assert.equals(timers[0].ms, 1500);
        timers[0].fn();
        assert.equals(played.join(','), 'step');
        assert.equals(gate.isOpen('u1'), false);
    });

    suite.test('演出完成後逾時計時器被取消，不會重複放行', () => {
        const { gate, timers } = harness();
        gate.open('u1', { lane: 0, depth: 7 });
        gate.close('u1');
        assert.equals(timers[0].cancelled, true);
    });

    suite.test('同一單位重開閘：舊閘排隊的移動先播完，新閘從新出兵格算', () => {
        const { gate } = harness();
        gate.open('u1', { lane: 1, depth: 7 });
        const played: string[] = [];
        gate.enqueue('u1', () => played.push('old'));
        gate.open('u1', { lane: 3, depth: 7 });
        assert.equals(played.join(','), 'old');
        assert.equals(gate.cellOf('u1')?.lane, 3);
    });

    suite.test('不同單位互不影響', () => {
        const { gate } = harness();
        gate.open('a', { lane: 0, depth: 7 });
        gate.open('b', { lane: 1, depth: 7 });
        const played: string[] = [];
        gate.enqueue('a', () => played.push('a'));
        gate.close('b');
        assert.equals(played.length, 0);
        assert.equals(gate.isOpen('a'), true);
    });

    suite.test('元件銷毀 cancelAll：取消所有逾時計時器並丟棄排隊移動，逾時後不再播放', () => {
        const { gate, timers } = harness();
        gate.open('a', { lane: 0, depth: 7 });
        gate.open('b', { lane: 1, depth: 7 });
        const played: string[] = [];
        gate.enqueue('a', () => played.push('a'));
        gate.cancelAll();
        assert.equals(timers.every(t => t.cancelled), true);
        assert.equals(gate.isOpen('a'), false);
        assert.equals(gate.isOpen('b'), false);
        timers.forEach(t => { if (!t.cancelled) t.fn(); });
        assert.equals(played.length, 0);
    });

    return suite;
}
