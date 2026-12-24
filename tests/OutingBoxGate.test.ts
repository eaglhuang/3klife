/**
 * OutingBoxGate.test.ts — 出巡滿分盲盒「離開也會領」的待領狀態
 *
 * 鎖住：沒開就關 → 自動領一次；已開再關 → 不重發；入帳中再點 → 不重送；失敗保留待領可重試；沒有待領 → 不領。
 */
import { assert, TestSuite } from './TestRunner';
import { OutingBoxGate, PendingOutingBox } from '../assets/scripts/core/outing/OutingBoxGate';

const pending = (seed = 's1'): PendingOutingBox => ({ boxName: '小錦囊盒', box: { type: 'gold', amount: 120 }, seed, actorId: '' });

export function createOutingBoxGateSuite(): TestSuite {
    const suite = new TestSuite('OutingBoxGate (出巡盲盒待領)');

    suite.test('沒開就關：待領的盒子領一次，入帳量回給呼叫端', async () => {
        const gate = new OutingBoxGate();
        gate.arm(pending());
        let calls = 0;
        const r = await gate.claimOnce(async () => { calls++; return 120; });
        assert.equals(1, calls);
        assert.equals('ok', r.kind);
        if (r.kind === 'ok') assert.equals(120, r.applied);
        assert.equals(null, gate.pending);
    });

    suite.test('已開再關：領過的盒子不再發（claimOnce 回 none，不呼叫入帳）', async () => {
        const gate = new OutingBoxGate();
        gate.arm(pending());
        let calls = 0;
        const claim = async () => { calls++; return 120; };
        await gate.claimOnce(claim);
        const again = await gate.claimOnce(claim);
        assert.equals('none', again.kind);
        assert.equals(1, calls);
    });

    suite.test('沒有待領（沒有盒子）就關：不領、不呼叫入帳', async () => {
        const gate = new OutingBoxGate();
        let calls = 0;
        const r = await gate.claimOnce(async () => { calls++; return 1; });
        assert.equals('none', r.kind);
        assert.equals(0, calls);
    });

    suite.test('入帳中再進來不重送（busy），入帳完成後只發一次', async () => {
        const gate = new OutingBoxGate();
        gate.arm(pending());
        let calls = 0;
        let release: (v: number) => void = () => undefined;
        const slow = () => { calls++; return new Promise<number | null>((res) => { release = res; }); };
        const first = gate.claimOnce(slow);
        const second = await gate.claimOnce(slow);
        assert.equals('busy', second.kind);
        release(120);
        const done = await first;
        assert.equals('ok', done.kind);
        assert.equals(1, calls);
        assert.equals('none', (await gate.claimOnce(slow)).kind);
        assert.equals(1, calls);
    });

    suite.test('入帳失敗（回 null 或拋錯）保留待領，可重試一次成功', async () => {
        const gate = new OutingBoxGate();
        gate.arm(pending());
        const failed = await gate.claimOnce(async () => null);
        assert.equals('fail', failed.kind);
        assert.isTrue(gate.pending !== null);
        const thrown = await gate.claimOnce(async () => { throw new Error('boom'); });
        assert.equals('fail', thrown.kind);
        const retry = await gate.claimOnce(async () => 0);
        assert.equals('ok', retry.kind);
        if (retry.kind === 'ok') assert.equals(0, retry.applied);
        assert.equals(null, gate.pending);
    });

    suite.test('換新盒子會重新待領（每次出巡各領一次）', async () => {
        const gate = new OutingBoxGate();
        gate.arm(pending('s1'));
        await gate.claimOnce(async () => 120);
        gate.arm(pending('s2'));
        const seeds: string[] = [];
        await gate.claimOnce(async (p) => { seeds.push(p.seed); return 120; });
        assert.equals('s2', seeds[0]);
    });

    return suite;
}
