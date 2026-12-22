/**
 * PROG-2-12613：伺服器持有 B 級分片（SRV-14 第 4.1、5.1、5.3、5.6 節；TC-SRV-BSAVE-06、07、13）。
 * 使用者 2026-12-21 20:35 決定現在就做：伺服器新增 b_state 表，玩家存檔格式不變。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SaveFullResponse, SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { bSliceHash } from '../../assets/scripts/shared/api/BSaveSlicer';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';

async function login(clock: FakeClock): Promise<TokenPair> {
    const res = await route(
        post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }),
        env,
        deps(clock),
    );
    return ((await res.json()) as { result: TokenPair }).result;
}

async function call<T = unknown>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown> = {}) {
    clock.advance(2_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return { status: res.status, body: (await res.json()) as ApiResult<T> };
}

function stub(pair: TokenPair): DurableObjectStub<PlayerAuthority> {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

function saveFull(clock: FakeClock, pair: TokenPair, snapshot: unknown, extra: Record<string, unknown> = {}) {
    return call<SaveFullResponse>(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot, ...extra }, idemKey: uniq('s') });
}

interface Row { slice: string; body: string; body_hash: string; ownership: string; applied_seq: number; bytes: number; [key: string]: SqlStorageValue }

async function rows(pair: TokenPair): Promise<Row[]> {
    return runInDurableObject(stub(pair), async (_i, state) =>
        state.storage.sql.exec<Row>('SELECT slice, body, body_hash, ownership, applied_seq, bytes FROM b_state ORDER BY slice').toArray());
}

const SNAP = {
    savedAt: 1,
    roster: [{ id: 'guanyu', str: 90 }, { id: 'zhangfei', str: 88 }],
    nurture: { generalId: 'guanyu', step: 1 },
    questState: { active: ['q1'] },
    favoriteGeneralIds: ['guanyu'],
};

describe('伺服器 B 級分片（PROG-2-12613）', () => {
    it('沒有分片時 save.pull 回 bstate missing；搬家後回 ready', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const before = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(before.body.ok && before.body.result.bstate).toBe('missing');
        const full = await saveFull(clock, pair, SNAP);
        expect(full.body.ok).toBe(true);
        const after = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(after.body.ok && after.body.result.bstate).toBe('ready');
    });

    it('搬家：第一次 save.full 切成分片、全部 mirror、雜湊與 shared 一致、C 級欄位不進分片', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const full = await saveFull(clock, pair, SNAP);
        expect(full.body.ok).toBe(true);
        if (full.body.ok) expect(full.body.result.bstate).toMatchObject({ migrated: true, stored: 4, rejected: [] });
        const r = await rows(pair);
        expect(r.map((x) => x.slice)).toEqual(['nurture', 'quests', 'roster:guanyu', 'roster:zhangfei']);
        for (const x of r) {
            expect(x.ownership).toBe('mirror');
            expect(x.applied_seq).toBe(0);
            expect(x.body_hash).toBe(bSliceHash(x.slice, JSON.parse(x.body)));
            expect(x.body).not.toContain('favoriteGeneralIds');
        }
    });

    it('檢查點：mirror 分片採用客戶端內容，名冊移除的武將分片一併刪掉', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await saveFull(clock, pair, SNAP);
        const next = { ...SNAP, roster: [{ id: 'guanyu', str: 95 }], nurture: { generalId: 'guanyu', step: 2 } };
        const full = await saveFull(clock, pair, next, { ackSeq: 0 });
        expect(full.body.ok).toBe(true);
        if (full.body.ok) expect(full.body.result.bstate).toMatchObject({ migrated: false, rejected: [], diverged: [] });
        const r = await rows(pair);
        expect(r.map((x) => x.slice)).toEqual(['nurture', 'quests', 'roster:guanyu']);
        expect(JSON.parse(r.find((x) => x.slice === 'roster:guanyu')!.body).str).toBe(95);
    });

    it('TC-SRV-BSAVE-07：檢查點 ackSeq 落後回 E715，整份忽略（快照與分片都不動）', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await saveFull(clock, pair, SNAP);
        await runInDurableObject(stub(pair), async (_i, state) => {
            state.storage.sql.exec("INSERT INTO meta (key, value) VALUES ('bstate_base_seq', '5') ON CONFLICT(key) DO UPDATE SET value = excluded.value");
        });
        const stale = await saveFull(clock, pair, { ...SNAP, roster: [] }, { ackSeq: 3 });
        expect(stale.body.ok).toBe(false);
        if (!stale.body.ok) expect(stale.body.errorCode).toBe('E715');
        expect((await rows(pair)).length).toBe(4);
        const pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(pull.body.ok && pull.body.result.saveRev).toBe(1);
    });

    it('TC-SRV-BSAVE-06：owned 分片被客戶端改過回 E712 記異常、伺服器不採用；其他分片照收', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await saveFull(clock, pair, SNAP);
        await runInDurableObject(stub(pair), async (_i, state) => {
            state.storage.sql.exec("UPDATE b_state SET ownership = 'owned' WHERE slice = 'roster:guanyu'");
        });
        const tampered = { ...SNAP, roster: [{ id: 'guanyu', str: 999 }, { id: 'zhangfei', str: 89 }] };
        const full = await saveFull(clock, pair, tampered, { ackSeq: 0 });
        expect(full.body.ok).toBe(true);
        if (full.body.ok) expect(full.body.result.bstate.diverged).toEqual(['roster:guanyu']);
        const r = await rows(pair);
        expect(JSON.parse(r.find((x) => x.slice === 'roster:guanyu')!.body).str).toBe(90);
        expect(JSON.parse(r.find((x) => x.slice === 'roster:zhangfei')!.body).str).toBe(89);
        const anomalies = await env.DB.prepare("SELECT code FROM anomaly_log WHERE player_id = ? AND code = 'E712'").bind(pair.playerId).all();
        expect(anomalies.results.length).toBe(1);
    });

    it('TC-SRV-BSAVE-13：save.pull 的 owned 分片內容來自伺服器，不是舊快照', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await saveFull(clock, pair, SNAP);
        const serverBody = { id: 'guanyu', str: 91 };
        await runInDurableObject(stub(pair), async (_i, state) => {
            state.storage.sql.exec("UPDATE b_state SET ownership = 'owned', body = ?, body_hash = ? WHERE slice = 'roster:guanyu'",
                JSON.stringify(serverBody), bSliceHash('roster:guanyu', serverBody));
        });
        const pull = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
        expect(pull.body.ok).toBe(true);
        if (!pull.body.ok) return;
        const snap = pull.body.result.snapshot as typeof SNAP;
        expect(snap.roster[0]).toEqual(serverBody);
        expect(snap.roster[1]).toEqual(SNAP.roster[1]);
        expect(snap.favoriteGeneralIds).toEqual(['guanyu']);
    });

    it('E714：超過 256 KB 的分片拒收，其他分片照收', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        const big = { ...SNAP, questState: { blob: 'x'.repeat(300 * 1024) } };
        const full = await saveFull(clock, pair, big);
        expect(full.body.ok).toBe(true);
        if (full.body.ok) expect(full.body.result.bstate.rejected).toEqual(['quests']);
        expect((await rows(pair)).map((x) => x.slice)).toEqual(['nurture', 'roster:guanyu', 'roster:zhangfei']);
    });
});

describe('分片寫回與降級（PROG-2-12614）', () => {
    it('重演結果寫回 owned 分片、推進 applied_seq 與 bstate_replay_seq；積壓時降 mirror', async () => {
        const clock = new FakeClock();
        const pair = await login(clock);
        await saveFull(clock, pair, SNAP);
        await runInDurableObject(stub(pair), async (_i, state) => {
            const { SqlBStateStore } = await import('../src/do/BStateStore');
            state.storage.sql.exec("UPDATE b_state SET ownership = 'owned' WHERE slice IN ('nurture', 'roster:guanyu')");
            const store = new SqlBStateStore(state.storage.sql);
            const loaded = store.loadState();
            expect(loaded.get('nurture')?.ownership).toBe('owned');
            store.writeBack({ nurture: { generalId: 'guanyu', step: 2 } }, 7, 9, 1_000);
            const row = state.storage.sql.exec<{ body: string; body_hash: string; applied_seq: number; rule_ver: number }>("SELECT body, body_hash, applied_seq, rule_ver FROM b_state WHERE slice = 'nurture'").toArray()[0];
            expect(JSON.parse(row.body)).toEqual({ generalId: 'guanyu', step: 2 });
            expect(row.body_hash).toBe(bSliceHash('nurture', { generalId: 'guanyu', step: 2 }));
            expect(row.applied_seq).toBe(7);
            expect(row.rule_ver).toBe(9);
            expect(store.replaySeq()).toBe(7);
            store.demote(['nurture', 'roster:guanyu']);
            const own = state.storage.sql.exec<{ ownership: string }>("SELECT ownership FROM b_state WHERE slice IN ('nurture', 'roster:guanyu')").toArray();
            expect(own.every((r) => r.ownership === 'mirror')).toBe(true);
        });
    });
});
