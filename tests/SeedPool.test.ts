/**
 * SeedPool.test.ts — 客戶端種子池（PROG-2-12480，SRV-01 doc_spec_1609 第 6.1 節第 1、2、4、5 條）
 * - 依序取用預發種子，不跳號、不重用；每批綁一個用途
 * - 預發種子用完改 deriveLocalSeed(該批最後一個, seq)；requiresIssued 的擲骰改回需要連線
 * - 先看不前進，命令真的產生紀錄才前進（命令失敗不跳號）
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { SeedPool, SEED_REFILL_THRESHOLD } from '../assets/scripts/core/api/seed/SeedPool';
import { requestSeedBatch, refillSeedPool } from '../assets/scripts/core/api/remote/SeedBatchClient';
import { HttpTransport } from '../assets/scripts/core/api/remote/HttpTransport';
import { LocalApiAdapter } from '../assets/scripts/core/api/localserver/LocalApiAdapter';
import { deriveLocalSeed } from '../assets/scripts/shared/api/LocalSeed';
import type { CommandRecord, SeedBatchResponse } from '../assets/scripts/shared/api/ServerProtocol';

function batch(batchId: string, purpose: string, seeds: number[], usedUpto = -1, issuedAt = 1_000): SeedBatchResponse {
    return { batchId, purpose, seeds, usedUpto, issuedAt, serverTime: issuedAt };
}

/** 先看再前進，模擬一筆命令成功 */
function take(pool: SeedPool, purpose: string, seq: number, opts?: { requiresIssued?: boolean }) {
    const p = pool.peek(purpose, seq, opts);
    if (p.ok) pool.consume(purpose, p.ref);
    return p;
}

export function createSeedPoolSuite(): TestSuite {
    const suite = new TestSuite('SeedPool (客戶端種子池 PROG-2-12480)');

    suite.test('依序取用預發種子，seedRef 帶批號與 index', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22, 33]));
        const a = take(pool, 'train', 1);
        const b = take(pool, 'train', 2);
        assert.isTrue(a.ok && a.seed === 11 && a.ref.kind === 'issued' && a.ref.batchId === 'b1' && a.ref.index === 0, JSON.stringify(a));
        assert.isTrue(b.ok && b.seed === 22 && b.ref.kind === 'issued' && b.ref.index === 1, JSON.stringify(b));
        assert.equals(1, pool.remaining('train'));
    });

    suite.test('只看不前進：同一個 seq 看兩次拿到同一個；沒 consume 不跳號', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        const first = pool.peek('train', 1);
        const again = pool.peek('train', 1);
        assert.equals(JSON.stringify(first), JSON.stringify(again));
        assert.equals(2, pool.remaining('train'));
    });

    suite.test('每批綁用途：不同用途各自取用', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11]));
        pool.accept(batch('b2', 'quest', [99]));
        const q = take(pool, 'quest', 1);
        assert.isTrue(q.ok && q.seed === 99, JSON.stringify(q));
        assert.equals(1, pool.remaining('train'));
    });

    suite.test('預發種子用完：改用 deriveLocalSeed(最後一個, seq)，seedRef 帶推導用的批號', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        take(pool, 'train', 1);
        take(pool, 'train', 2);
        const local = take(pool, 'train', 3);
        assert.isTrue(local.ok, JSON.stringify(local));
        if (local.ok) {
            assert.equals(deriveLocalSeed(22, 3), local.seed);
            assert.equals(JSON.stringify({ kind: 'local', seed: deriveLocalSeed(22, 3), batchId: 'b1' }), JSON.stringify(local.ref));
        }
    });

    suite.test('requiresIssued 的擲骰在預發種子用完時回需要連線，不用本機種子（第 5 條）', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'gacha', [7]));
        take(pool, 'gacha', 1);
        const r = pool.peek('gacha', 2, { requiresIssued: true });
        assert.isTrue(!r.ok && r.reason === 'needs_online', JSON.stringify(r));
    });

    suite.test('從未領過這個用途的種子：需要連線', () => {
        const pool = new SeedPool();
        const r = pool.peek('train', 1);
        assert.isTrue(!r.ok && r.reason === 'needs_online', JSON.stringify(r));
    });

    suite.test('伺服器回同一批（同用途未用完）：進度取兩邊較大者，不倒退', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22, 33]));
        take(pool, 'train', 1);
        take(pool, 'train', 2);
        pool.accept(batch('b1', 'train', [11, 22, 33], 0));
        assert.equals(1, pool.remaining('train'));
        pool.accept(batch('b1', 'train', [11, 22, 33], 2));
        assert.equals(0, pool.remaining('train'));
    });

    suite.test('新批取代用完的舊批；舊批還沒用完時不接受別批（避免跳號）', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        take(pool, 'train', 1);
        assert.isTrue(!pool.accept(batch('b2', 'train', [55])), '舊批未用完應拒收新批');
        take(pool, 'train', 2);
        assert.isTrue(pool.accept(batch('b2', 'train', [55], -1, 2_000)), '舊批用完應接受新批');
        const r = take(pool, 'train', 3);
        assert.isTrue(r.ok && r.seed === 55, JSON.stringify(r));
    });

    suite.test('consume 只接受目前這一個，重複或跳號丟錯', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        let threw = false;
        try { pool.consume('train', { kind: 'issued', batchId: 'b1', index: 1 }); } catch { threw = true; }
        assert.isTrue(threw, '跳號應丟錯');
    });

    suite.test('needsRefill：剩餘低於門檻或沒有種子就要補', () => {
        const pool = new SeedPool();
        assert.isTrue(pool.needsRefill('train'), '沒有種子要補');
        pool.accept(batch('b1', 'train', Array.from({ length: SEED_REFILL_THRESHOLD + 1 }, (_, i) => i)));
        assert.isTrue(!pool.needsRefill('train'), '足夠不用補');
        take(pool, 'train', 1);
        take(pool, 'train', 2);
        assert.isTrue(pool.needsRefill('train'), '低於門檻要補');
    });

    suite.test('存檔還原：snapshot 後重建，進度與本機推導都一樣', () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        take(pool, 'train', 1);
        const copy = new SeedPool(JSON.parse(JSON.stringify(pool.snapshot())));
        assert.equals(JSON.stringify(pool.peek('train', 2)), JSON.stringify(copy.peek('train', 2)));
        take(copy, 'train', 2);
        assert.equals(JSON.stringify({ ok: true, seed: deriveLocalSeed(22, 3), ref: { kind: 'local', seed: deriveLocalSeed(22, 3), batchId: 'b1' } }), JSON.stringify(copy.peek('train', 3)));
    });

    suite.test('還原壞掉的存檔不丟錯，視為空池', () => {
        const pool = new SeedPool({ v: 1, batches: { train: { batchId: 3, seeds: 'x' } } } as never);
        assert.equals(0, pool.remaining('train'));
    });

    // ── 連線領種子 ──

    suite.test('requestSeedBatch：帶 purpose、count 與權杖，成功回批次', async () => {
        let sent: { url: string; body: Record<string, unknown>; auth?: string } | undefined;
        const transport = new HttpTransport({
            baseUrl: 'https://api.test', platform: 'android', clientVersion: '1',
            fetch: async (url, init) => {
                sent = { url, body: JSON.parse(init.body ?? '{}'), auth: init.headers.authorization };
                return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ ok: true, serverTime: 5, result: batch('b9', 'train', [1, 2]) }) };
            },
        });
        const out = await requestSeedBatch(transport, 'tok', 'train', 20);
        assert.isTrue(out.ok && out.batch.batchId === 'b9', JSON.stringify(out));
        assert.equals('https://api.test/api/v1/rng/seeds', sent?.url);
        assert.equals('train', sent?.body.purpose);
        assert.equals(20, sent?.body.count);
        assert.equals('Bearer tok', sent?.auth);
    });

    suite.test('requestSeedBatch：伺服器回失敗或格式錯誤時回 ok:false', async () => {
        const mk = (status: number, body: unknown) => new HttpTransport({
            baseUrl: 'https://api.test', platform: 'android', clientVersion: '1',
            fetch: async () => ({ status, headers: { get: () => null }, text: async () => JSON.stringify(body) }),
        });
        const failed = await requestSeedBatch(mk(400, { ok: false, errorCode: 'E001' }), 'tok', 'train');
        assert.isTrue(!failed.ok, '失敗應回 ok:false');
        const bad = await requestSeedBatch(mk(200, { ok: true, result: { batchId: 'b', seeds: ['x'] } }), 'tok', 'train');
        assert.isTrue(!bad.ok, '種子不是 uint32 應回 ok:false');
    });

    suite.test('refillSeedPool：需要時才領，領到交給種子池', async () => {
        let calls = 0;
        const transport = new HttpTransport({
            baseUrl: 'https://api.test', platform: 'android', clientVersion: '1',
            fetch: async () => { calls++; return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ ok: true, result: batch('b1', 'train', Array.from({ length: 50 }, (_, i) => i)) }) }; },
        });
        const pool = new SeedPool();
        const auth = { accessToken: async () => 'tok' };
        assert.isTrue(await refillSeedPool(pool, transport, auth, 'train'), '應補到');
        assert.equals(50, pool.remaining('train'));
        assert.isTrue(!(await refillSeedPool(pool, transport, auth, 'train')), '足夠時不再領');
        assert.equals(1, calls);
        const noToken = { accessToken: async () => null };
        assert.isTrue(!(await refillSeedPool(new SeedPool(), transport, noToken, 'train')), '沒權杖不領');
    });

    // ── 命令處理器取種子 ──

    suite.test('LocalApiAdapter：ctx.drawSeed 取種子，seedRef 寫進命令紀錄並前進', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        const records: CommandRecord[] = [];
        const adapter = new LocalApiAdapter({ seedPool: pool, onCommandRecord: (r) => records.push(r) });
        const seen: number[] = [];
        adapter.register('wallet.earn', (_args, ctx) => {
            const d = ctx.drawSeed!('train');
            if (d.ok) seen.push(d.seed);
            return { result: {} };
        });
        await adapter.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        await adapter.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        await adapter.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        assert.equals(JSON.stringify([11, 22, deriveLocalSeed(22, 3)]), JSON.stringify(seen));
        assert.equals(JSON.stringify({ kind: 'issued', batchId: 'b1', index: 0 }), JSON.stringify(records[0].seedRef));
        assert.equals(JSON.stringify({ kind: 'local', seed: deriveLocalSeed(22, 3), batchId: 'b1' }), JSON.stringify(records[2].seedRef));
    });

    suite.test('LocalApiAdapter：命令失敗時種子不前進（不跳號）', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        const adapter = new LocalApiAdapter({ seedPool: pool, onCommandRecord: () => undefined });
        let fail = true;
        adapter.register('wallet.earn', (_args, ctx) => {
            ctx.drawSeed!('train');
            if (fail) throw new Error('boom');
            return { result: {} };
        });
        const r = await adapter.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        assert.isTrue(!r.ok, '應失敗');
        assert.equals(2, pool.remaining('train'));
        fail = false;
        await adapter.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        assert.equals(1, pool.remaining('train'));
    });

    suite.test('LocalApiAdapter：一筆命令只能取一次種子；沒給種子池時沒有 drawSeed', async () => {
        const pool = new SeedPool();
        pool.accept(batch('b1', 'train', [11, 22]));
        const adapter = new LocalApiAdapter({ seedPool: pool, onCommandRecord: () => undefined });
        adapter.register('wallet.earn', (_args, ctx) => { ctx.drawSeed!('train'); ctx.drawSeed!('train'); return { result: {} }; });
        const r = await adapter.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        assert.isTrue(!r.ok, '取兩次應失敗');
        const plain = new LocalApiAdapter();
        let has = true;
        plain.register('wallet.earn', (_args, ctx) => { has = ctx.drawSeed !== undefined; return { result: {} }; });
        await plain.cmd('wallet.earn', { currency: 'gold', amount: 1, reason: 'task' });
        assert.isTrue(!has, '沒有種子池時不應有 drawSeed');
    });

    return suite;
}
