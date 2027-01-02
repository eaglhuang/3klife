/**
 * GameIdWiring.test.ts — 手機端把這局的遊戲編號帶給伺服器（PROG-2-12729；總PM 2027-01-01 11:42）
 * - GameSession 露出 npcPlayerId（存檔原有欄位，不加新欄位）；開新局換編號。
 * - ServerLink 有 gameId 就放進命令批次；沒有（舊客戶端）就不帶，伺服器照舊。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { npcPlayerIdFromSeed } from '../assets/scripts/core/systems/NpcMemoryReadModel';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import { ServerLink, type KeyValueStore } from '../assets/scripts/core/api/remote/ServerLink';
import type { FetchLike } from '../assets/scripts/core/api/remote/HttpTransport';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

class MemoryKv implements KeyValueStore {
    public data = new Map<string, string>();
    public getItem(key: string): string | null { return this.data.get(key) ?? null; }
    public setItem(key: string, value: string): void { this.data.set(key, value); }
}

function fakeFetch(bodies: Array<Record<string, unknown>>): FetchLike {
    return async (url, init) => {
        const path = url.replace(/^https?:\/\/[^/]+/, '');
        const body = JSON.parse(String(init.body ?? 'null')) as Record<string, unknown>;
        const reply = (obj: unknown) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(obj) });
        const now = Date.now();
        if (path === '/api/v1/auth/guest') return reply({ v: 1, ok: true, serverTime: now, result: { playerId: 'p', accessToken: 't', accessExpiresAt: now + 900_000, refreshToken: 'r', refreshExpiresAt: now + 86_400_000 } });
        if (path === '/api/v1/rng/seeds') return reply({ v: 1, ok: true, serverTime: now, result: { batchId: 'b', purpose: body.purpose, seeds: [1, 2, 3], usedUpto: -1, issuedAt: now, serverTime: now } });
        if (path === '/api/v1/save/pull') return reply({ v: 1, ok: true, serverTime: now, result: { snapshot: null, anchorHash: null, saveRev: 0, aRev: 0, authority: {} } });
        if (path === '/api/v1/commands') {
            bodies.push(body);
            const cmds = body.commands as CommandRecord[];
            return reply({ v: 1, ok: true, saveRev: 0, ackSeq: cmds[cmds.length - 1].seq, delta: [], adjusted: [], serverTime: now });
        }
        return reply({ v: 1, ok: false, errorCode: 'E001', serverTime: now });
    };
}

const rec = (seq: number): CommandRecord => ({ seq, name: 'wallet.earn', args: {}, idemKey: `k-${seq}`, configVer: 'c', ruleVer: 1, clientTime: 0 });

export function createGameIdWiringSuite(): TestSuite {
    const suite = new TestSuite('GameIdWiring (手機端帶遊戲編號 PROG-2-12729)');

    suite.test('GameSession 露出這局的遊戲編號，開新局換編號', async () => {
        const s = new GameSession(7);
        s.startNewGame(5);
        assert.equals(npcPlayerIdFromSeed(5), s.npcPlayerId);
        s.startNewGame(6);
        assert.equals(npcPlayerIdFromSeed(6), s.npcPlayerId);
    });

    suite.test('ServerLink 有 gameId：命令批次帶上', async () => {
        const bodies: Array<Record<string, unknown>> = [];
        const outbox = new CommandOutbox();
        outbox.append(rec(1));
        const link = new ServerLink({ baseUrl: 'http://127.0.0.1:8787', fetch: fakeFetch(bodies), platform: 'web', clientVersion: 't', storage: new MemoryKv(), outbox, newDeviceId: () => 'test-device-0001', gameId: () => 'game-B' });
        await link.sync();
        assert.equals('game-B', bodies[0]?.gameId);
    });

    suite.test('ServerLink 沒有 gameId（舊客戶端）：不帶', async () => {
        const bodies: Array<Record<string, unknown>> = [];
        const outbox = new CommandOutbox();
        outbox.append(rec(1));
        const link = new ServerLink({ baseUrl: 'http://127.0.0.1:8787', fetch: fakeFetch(bodies), platform: 'web', clientVersion: 't', storage: new MemoryKv(), outbox, newDeviceId: () => 'test-device-0001' });
        await link.sync();
        assert.isTrue(bodies.length === 1 && !('gameId' in bodies[0]));
    });

    return suite;
}
