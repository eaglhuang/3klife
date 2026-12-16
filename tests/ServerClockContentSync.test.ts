/**
 * ServerClockContentSync.test.ts — 客戶端記伺服器時間差、離線以單調時鐘推算；內容包下載清單（PROG-2-11670，doc_spec_1609 §6、§7）
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { assert, TestSuite } from './TestRunner';
import { ServerClock } from '../assets/scripts/core/api/remote/ServerClock';
import { planContentDownloads } from '../assets/scripts/core/api/remote/ContentSync';
import { HttpTransport } from '../assets/scripts/core/api/remote/HttpTransport';
import type { ManifestResponse } from '../assets/scripts/shared/api/ServerProtocol';

export function createServerClockContentSyncSuite(): TestSuite {
    const suite = new TestSuite('ServerClock／ContentSync (時間差與內容包 PROG-2-11670)');

    suite.test('收到 serverTime 後以單調時鐘推算伺服器時間，不受手機時鐘影響', () => {
        let mono = 1_000;
        const clock = new ServerClock(() => mono);
        assert.equals(false, clock.synced);
        clock.observe(5_000_000);
        mono += 60_000;
        assert.equals(5_060_000, clock.now());
        assert.isTrue(clock.synced);
    });

    suite.test('離線期間可得的時間只算伺服器時間差，手機時鐘調快不算', () => {
        let mono = 0;
        const clock = new ServerClock(() => mono);
        clock.observe(10_000);
        const start = clock.now();
        mono += 3_600_000;
        assert.equals(3_600_000, clock.elapsedSince(start));
        assert.equals(0, clock.elapsedSince(start + 9_999_999));
    });

    suite.test('沒同步過就退回本機時間差 0（不可負）', () => {
        const clock = new ServerClock(() => 500);
        assert.equals(500, clock.now());
    });

    suite.test('只下載 MD5 跟本機不同的包；沿用 CloudSyncGuard 比對', () => {
        const res: ManifestResponse = {
            latest: { config: 'c2', dialogue: 'd5' },
            downloads: [
                { kind: 'config', version: 'c2', url: 'https://cdn.test/config/c2.json', md5: 'AA', bytes: 10 },
                { kind: 'dialogue', version: 'd5', url: 'https://cdn.test/dialogue/d5.json', md5: 'bb', bytes: 20 },
            ],
            serverTime: 1,
        };
        const plan = planContentDownloads(res, { config: { md5: 'aa', bytes: 10 } });
        assert.equals(1, plan.downloads.length);
        assert.equals('dialogue', plan.downloads[0].kind);
        assert.equals(20, plan.downloadBytes);
        assert.equals('c2', plan.have.config);
        assert.equals('d5', plan.have.dialogue);
    });

    suite.test('非 https 位址不下載', () => {
        const res: ManifestResponse = {
            latest: { config: 'c2' },
            downloads: [{ kind: 'config', version: 'c2', url: 'http://cdn.test/config/c2.json', md5: 'aa', bytes: 10 }],
            serverTime: 1,
        };
        assert.equals(0, planContentDownloads(res, {}).downloads.length);
    });

    suite.test('HttpTransport 收到任何帶 serverTime 的回應都交給 ServerClock 記時間差', async () => {
        let mono = 0;
        const clock = new ServerClock(() => mono);
        const t = new HttpTransport({
            baseUrl: 'https://api.test', platform: 'android', clientVersion: '1', serverClock: clock,
            fetch: async () => ({ status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ ok: true, serverTime: 7_000 }) }),
        });
        await t.post('/api/v1/query', {});
        mono += 1_000;
        assert.equals(8_000, clock.now());
    });

    return suite;
}
