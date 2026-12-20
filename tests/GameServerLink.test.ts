/**
 * GameServerLink.test.ts — 遊戲連伺服器（PROG-2-12501）
 *
 * 鎖住：
 * - 位址解析比照中台：全域 GAME_API_URL 優先；本機開發主機預設 127.0.0.1:8787；公開站不連。
 * - ServerLink.sync()：訪客登入 → 補 reward 種子 → outbox 待送紀錄上傳到 /api/v1/commands，照 ackSeq 清掉。
 * - 存檔版本不符（E102 REV_CONFLICT）先 save/pull 取版本再送一次。
 * - 連不上：紀錄留在 outbox，回報離線。
 * - 權杖、種子池、存檔版本存在本機儲存，重開遊戲沿用（不重複登入、不重領種子）。
 *
 * Unity 對照：像 NetworkManager 開機時連 Dedicated Server，離線時把操作排在佇列，連上再一次送出。
 */
import { assert, TestSuite } from './TestRunner';
import { CommandOutbox } from '../assets/scripts/core/api/outbox/CommandOutbox';
import type { FetchLike } from '../assets/scripts/core/api/remote/HttpTransport';
import { GAME_API_LOCAL_DEV_URL, resolveGameApiBaseUrl } from '../assets/scripts/core/api/remote/GameApiEndpoint';
import { COMMANDS_ROUTE } from '../assets/scripts/core/api/remote/CommandUploader';
import { ServerLink, type KeyValueStore } from '../assets/scripts/core/api/remote/ServerLink';
import { API_ERRORS } from '../assets/scripts/shared/api/ApiErrors';
import type { CommandRecord } from '../assets/scripts/shared/api/ServerProtocol';

class MemoryKv implements KeyValueStore {
    public data = new Map<string, string>();
    public getItem(key: string): string | null { return this.data.get(key) ?? null; }
    public setItem(key: string, value: string): void { this.data.set(key, value); }
}

/** 假伺服器：只做 ServerLink 會打的端點，記下每次呼叫；種子一批 50 個（同伺服器預設） */
class FakeServer {
    public calls: string[] = [];
    public saveRev = 0;
    public ackedSeq = 0;
    public uploaded: CommandRecord[] = [];
    public offline = false;
    public guestCount = 0;

    public readonly fetch: FetchLike = async (url, init) => {
        if (this.offline) throw new Error('connect ECONNREFUSED');
        const path = url.replace(/^https?:\/\/[^/]+/, '');
        this.calls.push(path);
        const body = JSON.parse(String(init.body ?? 'null')) as Record<string, unknown>;
        const reply = (obj: unknown) => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify(obj) });
        const now = Date.now();
        switch (path) {
            case '/api/v1/auth/guest':
                this.guestCount += 1;
                return reply({ v: 1, reqId: body.reqId, ok: true, serverTime: now, result: {
                    playerId: 'p_test', accessToken: 'tok', accessExpiresAt: now + 900_000, refreshToken: 'r', refreshExpiresAt: now + 86_400_000,
                } });
            case '/api/v1/rng/seeds':
                return reply({ v: 1, ok: true, serverTime: now, result: {
                    batchId: 'b1', purpose: body.purpose, seeds: Array.from({ length: 50 }, (_, i) => 11 + i), usedUpto: -1, issuedAt: now, serverTime: now,
                } });
            case '/api/v1/save/pull':
                return reply({ v: 1, ok: true, saveRev: this.saveRev, serverTime: now, result: { snapshot: null, anchorHash: null, saveRev: this.saveRev, aRev: 0, authority: {} } });
            case '/api/v1/commands': {
                if (body.baseRev !== this.saveRev) {
                    return reply({ v: 1, ok: false, errorCode: API_ERRORS.REV_CONFLICT.code, reason: 'REV_CONFLICT', message: 'rev', serverTime: now, saveRev: this.saveRev });
                }
                const cmds = body.commands as CommandRecord[];
                this.uploaded.push(...cmds);
                this.ackedSeq = cmds.length ? cmds[cmds.length - 1].seq : this.ackedSeq;
                return reply({ v: 1, reqId: body.reqId, ok: true, saveRev: this.saveRev, ackSeq: this.ackedSeq, delta: [], adjusted: [], serverTime: now });
            }
            default:
                return { status: 404, headers: { get: () => null }, text: async () => '{"ok":false}' };
        }
    };
}

function record(seq: number): CommandRecord {
    return { seq, name: 'wallet.earn', args: { currency: 'gold', amount: seq, reason: 'TEST' }, idemKey: `k${seq}`, configVer: 'c1', ruleVer: 7, clientTime: 1_000 + seq };
}

function link(server: FakeServer, storage: KeyValueStore, outbox: CommandOutbox): ServerLink {
    return new ServerLink({ baseUrl: 'http://127.0.0.1:8787', fetch: server.fetch, platform: 'web', clientVersion: '0.0.0-test', storage, outbox, newDeviceId: () => 'test-device-0001' });
}

export function createGameServerLinkSuite(): TestSuite {
    const suite = new TestSuite('GameServerLink (遊戲連伺服器 PROG-2-12501)');

    suite.test('位址解析：全域設定優先；本機開發主機預設 127.0.0.1:8787；公開站與非字串設定不連', () => {
        assert.equals('https://api.example.com', resolveGameApiBaseUrl({ hostname: 'example.github.io', configuredUrl: 'https://api.example.com/' }));
        assert.equals(GAME_API_LOCAL_DEV_URL, resolveGameApiBaseUrl({ hostname: 'localhost' }));
        assert.equals(GAME_API_LOCAL_DEV_URL, resolveGameApiBaseUrl({ hostname: '127.0.0.1' }));
        assert.equals('http://127.0.0.1:8787', GAME_API_LOCAL_DEV_URL);
        assert.equals('', resolveGameApiBaseUrl({ hostname: 'example.github.io' }));
        assert.equals('', resolveGameApiBaseUrl({ hostname: null, configuredUrl: 42 }));
    });

    suite.test('sync：登入、補 reward 種子、上傳待送紀錄並照 ackSeq 清掉', async () => {
        const server = new FakeServer();
        const outbox = new CommandOutbox();
        outbox.append(record(1));
        outbox.append(record(2));
        const report = await link(server, new MemoryKv(), outbox).sync();
        assert.isTrue(report.online);
        assert.isTrue(report.signedIn);
        assert.equals('reward', report.seedsRefilled.join(','));
        assert.equals('ok', report.upload.kind);
        assert.equals('1,2', server.uploaded.map((r) => r.seq).join(','));
        assert.equals(0, outbox.size);
        assert.equals(2, outbox.ackedSeq);
    });

    suite.test('領到的種子在本機種子池可用，來源是伺服器發的批次', async () => {
        const server = new FakeServer();
        const l = link(server, new MemoryKv(), new CommandOutbox());
        await l.sync();
        const peek = l.seedPool.peek('reward', 1);
        assert.isTrue(peek.ok);
        if (peek.ok) {
            assert.equals(11, peek.seed);
            assert.equals('issued', peek.ref.kind);
        }
    });

    suite.test('沒有待送紀錄就不打 /api/v1/commands', async () => {
        const server = new FakeServer();
        const report = await link(server, new MemoryKv(), new CommandOutbox()).sync();
        assert.equals('idle', report.upload.kind);
        assert.isFalse(server.calls.includes(COMMANDS_ROUTE));
    });

    suite.test('存檔版本不符：先 save/pull 取版本再送一次', async () => {
        const server = new FakeServer();
        server.saveRev = 3;
        const storage = new MemoryKv();
        storage.setItem('server.baseRev', '0');
        const outbox = new CommandOutbox();
        outbox.append(record(1));
        const report = await link(server, storage, outbox).sync();
        assert.equals('ok', report.upload.kind);
        assert.equals(0, outbox.size);
        assert.equals('3', storage.getItem('server.baseRev'));
        const order = server.calls.filter((c) => c === COMMANDS_ROUTE || c === '/api/v1/save/pull');
        assert.equals(`${COMMANDS_ROUTE},/api/v1/save/pull,${COMMANDS_ROUTE}`, order.join(','));
    });

    suite.test('連不上：紀錄留在 outbox，回報離線、不丟錯', async () => {
        const server = new FakeServer();
        server.offline = true;
        const outbox = new CommandOutbox();
        outbox.append(record(1));
        const report = await link(server, new MemoryKv(), outbox).sync();
        assert.isFalse(report.online);
        assert.equals(1, outbox.size);
    });

    suite.test('權杖、種子池、存檔版本存在本機儲存：重開不重複登入、不重領種子', async () => {
        const server = new FakeServer();
        const storage = new MemoryKv();
        await link(server, storage, new CommandOutbox()).sync();
        const seedCalls = server.calls.filter((c) => c === '/api/v1/rng/seeds').length;
        const again = link(server, storage, new CommandOutbox());
        const report = await again.sync();
        assert.equals(1, server.guestCount);
        assert.equals(seedCalls, server.calls.filter((c) => c === '/api/v1/rng/seeds').length);
        assert.equals(0, report.seedsRefilled.length);
        assert.equals(50, again.seedPool.remaining('reward'));
    });

    suite.test('同時呼叫兩次 sync 只跑一輪（存檔連續觸發不重送）', async () => {
        const server = new FakeServer();
        const outbox = new CommandOutbox();
        outbox.append(record(1));
        const l = link(server, new MemoryKv(), outbox);
        await Promise.all([l.sync(), l.sync()]);
        assert.equals(1, server.uploaded.length);
    });

    return suite;
}
