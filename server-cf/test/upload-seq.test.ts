/**
 * 上傳序號：真客戶端 CommandOutbox＋uploadOutbox 對本機 Miniflare 的 PlayerAuthority（不打網路）。
 * 合併後不連續、新帳號水位 0、舊存檔補傳、回應遺失重送不重複入帳、原有保護仍在。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { CommandOutbox } from '../../assets/scripts/core/api/outbox/CommandOutbox';
import { uploadOutbox, type UploadState } from '../../assets/scripts/core/api/remote/CommandUploader';
import type { HttpTransport } from '../../assets/scripts/core/api/remote/HttpTransport';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import type { CommandRecord, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { FakeClock, deps, post, uniq } from './helpers';

function earn(seq: number, amount = 1): CommandRecord {
    return { seq, name: 'wallet.earn', args: { currency: 'gold', amount, reason: 'T' }, idemKey: `k${seq}`, configVer: 'c1', ruleVer: RULE_VER, clientTime: 0 };
}

function grant(seq: number): CommandRecord {
    return { ...earn(seq), name: 'item.grant', args: { itemId: 'a', qty: 1 } };
}

/** 舊存檔的 outbox 欄位 */
function legacy(ackedSeq: number, records: CommandRecord[]): CommandOutbox {
    const outbox = new CommandOutbox();
    outbox.restore({ v: 1, ackedSeq, records });
    return outbox;
}

async function account() {
    const clock = new FakeClock();
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    const pair = ((await res.json()) as { result: TokenPair }).result;
    const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
    await runInDurableObject(stub, async (inst: PlayerAuthority) => { inst.clock = clock; });
    let drop = 0;
    const transport = {
        post: async (path: string, body: unknown) => {
            clock.advance(1_000);
            const r = await route(post(path, body, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
            const json = await r.json();
            if (drop > 0) {
                drop -= 1;
                return { kind: 'network' };
            }
            return { kind: 'http', status: r.status, body: json };
        },
    } as unknown as HttpTransport;
    const state: UploadState = { baseRev: 0 };
    const upload = (outbox: CommandOutbox) => uploadOutbox(outbox, transport, pair.accessToken, state, { config: '' });
    return {
        upload,
        /** 舊版客戶端的封包：不帶 prevSeq */
        raw: async (commands: CommandRecord[]) => (await transport.post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: commands[0].seq, commands, have: {} }, pair.accessToken) as { body: unknown }).body,
        loseNextResponse: () => { drop = 1; },
        drain: async (outbox: CommandOutbox) => {
            for (let i = 0; i < 20 && outbox.size > 0; i++) {
                if ((await upload(outbox)).kind === 'rejected') return 'rejected';
            }
            return outbox.size === 0 ? 'ok' : 'stuck';
        },
        rows: () => runInDurableObject(stub, async (_i, s) => s.storage.sql
            .exec<{ seq: number; name: string; args_json: string; reason: string | null }>('SELECT seq, name, args_json, reason FROM command_log ORDER BY seq').toArray()),
    };
}

const gold = (rows: { name: string; args_json: string }[]) => rows.reduce((n, r) => n + (r.name === 'wallet.earn' ? (JSON.parse(r.args_json) as { amount: number }).amount : 0), 0);

describe('上傳序號（客戶端 outbox → PlayerAuthority）', () => {
    it('合併 wallet.earn 後序號不連續仍可上傳，總額不變、不誤報重演不一致', async () => {
        const a = await account();
        const outbox = new CommandOutbox({ compactThreshold: 3 });
        for (let i = 1; i <= 8; i++) outbox.append(i === 5 ? grant(i) : { ...earn(i), localResultHash: 'per-record' });
        expect(await a.drain(outbox)).toBe('ok');
        expect(outbox.ackedSeq).toBe(8);
        const rows = await a.rows();
        expect(gold(rows)).toBe(7);
        expect(rows.filter(r => r.seq === 4 || r.seq === 8).map(r => r.reason)).toEqual([null, null]);
    });

    it('新帳號水位 0、本機序號不從 1 開始', async () => {
        const a = await account();
        const outbox = legacy(500, [earn(501), grant(502)]);
        expect(await a.drain(outbox)).toBe('ok');
        expect(outbox.ackedSeq).toBe(502);
    });

    it('舊存檔：缺號＋不從 1 開始＋舊合併紀錄，跨多批、中途回應遺失，每筆只記一次', async () => {
        const a = await account();
        const records: CommandRecord[] = [{ ...earn(45, 5), merged: { fromSeq: 41, firstIdemKey: 'k41', count: 5 } }];
        for (let i = 0; i < 449; i++) records.push(earn(47 + i * 2));
        const outbox = legacy(0, records);
        await a.upload(outbox);
        a.loseNextResponse();
        expect(await a.drain(outbox)).toBe('ok');
        const rows = await a.rows();
        expect(rows).toHaveLength(450);
        expect(gold(rows)).toBe(454);
    });

    it('送出過的紀錄不再被合併（回應遺失後又有新收入）', async () => {
        const a = await account();
        const outbox = new CommandOutbox({ compactThreshold: 2 });
        outbox.append(earn(1, 10));
        outbox.append(earn(2, 10));
        a.loseNextResponse();
        await a.upload(outbox);
        outbox.append(earn(3, 1));
        outbox.append(earn(4, 1));
        expect(await a.drain(outbox)).toBe('ok');
        expect(gold(await a.rows())).toBe(22);
    });

    it('送出記號沒存到就重開、舊紀錄併進新收入：伺服器扣掉已入帳部分', async () => {
        const a = await account();
        expect(await a.drain(legacy(0, [earn(1, 10), earn(2, 10)]))).toBe('ok');
        const outbox = legacy(0, [{ ...earn(3, 21), merged: { fromSeq: 1, firstIdemKey: 'k1', count: 3 } }]);
        expect(await a.drain(outbox)).toBe('ok');
        expect(gold(await a.rows())).toBe(21);
    });

    it('保護仍在：佇列中少一筆、順序倒置、客戶端水位超前伺服器、非 wallet.earn 的 merged 都整批拒收', async () => {
        const a = await account();
        expect(await a.drain(legacy(0, [grant(1), grant(2)]))).toBe('ok');
        const send = async (commands: unknown[]) => {
            const fake = { size: commands.length, ackedSeq: 2, peekBatch: () => commands, ack: () => 0, markSent: () => undefined };
            return (await a.upload(fake as unknown as CommandOutbox)).kind;
        };
        // 客戶端超前（伺服器掉資料或另一台裝置）
        expect(await a.drain(legacy(500, [grant(501)]))).toBe('rejected');
        expect(await send([grant(7), grant(6)])).toBe('rejected');
        expect(await send([{ ...grant(5), merged: { fromSeq: 3, firstIdemKey: 'x', count: 3 } }])).toBe('rejected');
        expect(await a.rows()).toHaveLength(2);
    });

    it('舊客戶端（不帶 prevSeq）對新伺服器：合併與新帳號起號可收，真缺號仍拒收', async () => {
        const send = async (commands: CommandRecord[]) => (await account()).raw(commands);
        expect(await send([earn(9), { ...earn(12, 3), merged: { fromSeq: 10, firstIdemKey: 'k10', count: 3 } }])).toMatchObject({ ok: true, ackSeq: 12 });
        expect(await send([grant(1), grant(3)])).toMatchObject({ ok: false, errorCode: 'E001' });
    });
});
