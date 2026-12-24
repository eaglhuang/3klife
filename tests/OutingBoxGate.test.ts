/**
 * OutingBoxGate.test.ts — 出巡滿分盲盒「離開也會領」的待領狀態
 *
 * 鎖住：沒開就關 → 自動領一次；已開再關 → 不重發；入帳中再點 → 不重送；失敗保留待領可重試；沒有待領 → 不領。
 */
import { assert, TestSuite } from './TestRunner';
import { OutingBoxGate, PendingOutingBox, clearPendingBox, peekPendingBox, resolvePendingOnResume, savePendingBox } from '../assets/scripts/core/outing/OutingBoxGate';

class MemStore { public m = new Map<string, string>(); getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; } setItem(k: string, v: string) { this.m.set(k, v); } removeItem(k: string) { this.m.delete(k); } }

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

    suite.test('錦囊產生即記待領；關閉後重開（新 gate 讀快照）補發一次；領後清，再重開不再發', async () => {
        const store = new MemStore();
        const first = new OutingBoxGate();
        const p = pending('s9');
        first.arm(p); savePendingBox(store, p);
        // 玩家直接關閉（沒按打開）→ 領一次
        let calls = 0;
        const claim = async () => { calls++; return 120; };
        const ok = await first.claimOnce(claim);
        assert.equals('ok', ok.kind);
        clearPendingBox(store);
        // 重開：快照已清，不補發
        const reopen = peekPendingBox(store);
        assert.equals(null, reopen);
        assert.equals(1, calls);
    });

    suite.test('強制關閉後重開：快照還在就補發一次；補發失敗保留快照、下次再補', async () => {
        const store = new MemStore();
        savePendingBox(store, pending('s7'));
        const resumed = peekPendingBox(store);
        assert.equals('s7', resumed!.seed);
        const gate = new OutingBoxGate();
        gate.arm(resumed!);
        assert.equals('fail', (await gate.claimOnce(async () => null)).kind);
        assert.equals('s7', peekPendingBox(store)!.seed);
        const gate2 = new OutingBoxGate();
        gate2.arm(peekPendingBox(store)!);
        assert.equals('ok', (await gate2.claimOnce(async () => 120)).kind);
        clearPendingBox(store);
        assert.equals(null, peekPendingBox(store));
    });

    suite.test('連點兩下：入帳中第二次回 busy，只入帳一次；壞掉的快照視為沒有', async () => {
        const store = new MemStore();
        store.setItem('outing-pending-box-1224', '{bad');
        assert.equals(null, peekPendingBox(store));
        const gate = new OutingBoxGate();
        gate.arm(pending('s5'));
        let calls = 0;
        let release: (v: number) => void = () => undefined;
        const slow = () => { calls++; return new Promise<number | null>((res) => { release = res; }); };
        const a = gate.claimOnce(slow);
        assert.equals('busy', (await gate.claimOnce(slow)).kind);
        release(120);
        assert.equals('ok', (await a).kind);
        assert.equals(1, calls);
    });

    suite.test('存完還沒清待領就被關：重開時主存檔已有已領記號 → 只清待領、不再發', async () => {
        const store = new MemStore();
        const p = pending('s11');
        savePendingBox(store, p);
        const gate = new OutingBoxGate();
        gate.arm(p);
        let calls = 0;
        assert.equals('ok', (await gate.claimOnce(async () => { calls++; return 120; })).kind);
        // 此時還沒 clearPendingBox 就被關（快照仍在）；重開只查主存檔記號
        const resumed = resolvePendingOnResume(store, (seed) => seed === 's11');
        assert.equals(null, resumed);
        assert.equals(null, peekPendingBox(store));
        assert.equals(1, calls);
    });

    suite.test('重開且主存檔沒有記號 → 回待領交給補發，快照保留', () => {
        const store = new MemStore();
        savePendingBox(store, pending('s12'));
        const resumed = resolvePendingOnResume(store, () => false);
        assert.equals('s12', resumed!.seed);
        assert.equals('s12', peekPendingBox(store)!.seed);
    });

    suite.test('存檔失敗（入帳回 null）→ 待領保留，重開仍補發', async () => {
        const store = new MemStore();
        const p = pending('s13');
        savePendingBox(store, p);
        const gate = new OutingBoxGate();
        gate.arm(p);
        assert.equals('fail', (await gate.claimOnce(async () => null)).kind);
        assert.equals('s13', resolvePendingOnResume(store, () => false)!.seed);
    });

    return suite;
}
