/**
 * PROG-2-12725：伺服器嚴重錯誤紀錄收件口（總PM 12/30 08:54；使用者 12/30 09:25「照做並回信」）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。不部署、不建正式資料庫。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { route } from '../src/worker';
import {
    CRASH_LIMITS, crashDayOf, ingestCrash, purgeOldCrashes, scrubCrashText, topCrashes, validateCrashBatch, type CrashItem,
} from '../src/crash/CrashIntake';
import { FakeClock, deps, uniq } from './helpers';

const db = env.CRASH_DB as D1Database;

const item = (over: Record<string, unknown> = {}): CrashItem => ({ fp: 'abc123', msg: 'TypeError: x is undefined', stack: ['at a (main.js:1)', 'at b', 'at c'], ver: '0.65.0', screen: 'Lobby', os: 'android', n: 1, ...over }) as CrashItem;
const on = { ...env, CRASH_INGEST: 'on', OPS_TOKEN: 'test-ops-token' } as typeof env;
const send = (body: unknown, e = on, clock = new FakeClock()) =>
    route(new Request('https://x/api/v1/crash', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), e, deps(clock));
const anon = () => uniq('anon-0123456789');

describe('錯誤收件口：格式（PROG-2-12725）', () => {
    it('上限：一次 10 筆、單筆 500 位元組', () => {
        expect(CRASH_LIMITS.maxItems).toBe(10);
        expect(CRASH_LIMITS.maxItemBytes).toBe(500);
        expect(CRASH_LIMITS.retentionDays).toBe(90);
        expect(CRASH_LIMITS.perDevicePerDay).toBe(50);
    });

    it('超過 10 筆、單筆太大、欄位不對：整包拒收', () => {
        expect(validateCrashBatch({ v: 1, anon: anon(), items: Array.from({ length: 11 }, () => item()) }).ok).toBe(false);
        expect(validateCrashBatch({ v: 1, anon: anon(), items: [item({ screen: 'x'.repeat(600) })] }).ok).toBe(false);
        expect(validateCrashBatch({ v: 1, anon: anon(), items: [item({ fp: 'has space' })] }).ok).toBe(false);
        expect(validateCrashBatch({ v: 1, anon: 'short', items: [item()] }).ok).toBe(false);
        expect(validateCrashBatch({ v: 1, anon: anon(), items: [item({ os: 'symbian' })] }).ok).toBe(false);
        expect(validateCrashBatch({ v: 1, anon: anon(), items: [item({ stack: ['1', '2', '3', '4'] })] }).ok).toBe(false);
        expect(validateCrashBatch({ v: 1, anon: anon(), items: [item()] }).ok).toBe(true);
    });

    it('訊息截到 120 字；去掉像信箱與長串數字的字樣', () => {
        const s = scrubCrashText('user a.b@mail.com id 0912345678 ' + 'y'.repeat(200), 120);
        expect(s.length).toBeLessThanOrEqual(120);
        expect(s).not.toContain('@');
        expect(s).not.toContain('0912345678');
    });

    it('日期用台北時間切', () => {
        expect(crashDayOf(Date.UTC(2026, 11, 29, 16, 30))).toBe('2026-12-30');
        expect(crashDayOf(Date.UTC(2026, 11, 29, 15, 59))).toBe('2026-12-29');
    });
});

describe('錯誤收件口：寫入與統計（PROG-2-12725）', () => {
    it('同指紋同版本同日只加次數；影響裝置另外算', async () => {
        const now = Date.UTC(2026, 11, 30, 2);
        const fp = uniq('fp').replace(/[^A-Za-z0-9]/g, '');
        await ingestCrash(db, [item({ fp, n: 2 })], 'anon-aaaaaaaaaaaaaaaa', now);
        await ingestCrash(db, [item({ fp, n: 3 })], 'anon-aaaaaaaaaaaaaaaa', now);
        await ingestCrash(db, [item({ fp, n: 1 })], 'anon-bbbbbbbbbbbbbbbb', now);
        const top = await topCrashes(db, '0.65.0');
        const row = top.byCount.find((r) => r.fp === fp);
        expect(row).toMatchObject({ count: 6, devices: 2 });
        expect(top.byDevices.some((r) => r.fp === fp)).toBe(true);
    });

    it('不存 IP、信箱、存檔內容：表裡沒有這些欄位', async () => {
        const cols = (await db.prepare("SELECT name FROM pragma_table_info('crash_daily')").all<{ name: string }>()).results.map((r) => r.name);
        for (const bad of ['ip', 'email', 'name', 'save', 'player_id']) expect(cols).not.toContain(bad);
    });

    it('每裝置每日 50 筆，超過不寫', async () => {
        const now = Date.UTC(2026, 11, 30, 3);
        const a = 'anon-cccccccccccccccc';
        const fp = uniq('lim').replace(/[^A-Za-z0-9]/g, '');
        for (let i = 0; i < 6; i++) await ingestCrash(db, Array.from({ length: 10 }, () => item({ fp })), a, now);
        const top = await topCrashes(db, '0.65.0');
        expect(top.byCount.find((r) => r.fp === fp)?.count).toBe(50);
    });

    it('總量到上限：只加既有指紋的次數，不收新指紋', async () => {
        const now = Date.UTC(2026, 11, 30, 4);
        const old = uniq('old').replace(/[^A-Za-z0-9]/g, '');
        await ingestCrash(db, [item({ fp: old })], 'anon-dddddddddddddddd', now);
        const out = await ingestCrash(db, [item({ fp: old }), item({ fp: uniq('new').replace(/[^A-Za-z0-9]/g, '') })], 'anon-eeeeeeeeeeeeeeee', now, { capBytes: 1 });
        expect(out).toMatchObject({ counted: 1, dropped: 1 });
    });

    it('90 天前的自動清掉', async () => {
        const fp = uniq('aged').replace(/[^A-Za-z0-9]/g, '');
        const then = Date.UTC(2026, 8, 1, 2);
        await ingestCrash(db, [item({ fp })], 'anon-ffffffffffffffff', then);
        await purgeOldCrashes(db, then + 91 * 24 * 3600 * 1000);
        const left = await db.prepare('SELECT COUNT(*) AS n FROM crash_daily WHERE fp = ?').bind(fp).first<{ n: number }>();
        expect(Number(left?.n)).toBe(0);
    });
});

describe('錯誤收件口：路由、開關、查詢權限（PROG-2-12725）', () => {
    it('開關關著（預設）：回 202 但不寫', async () => {
        const fp = uniq('off').replace(/[^A-Za-z0-9]/g, '');
        const res = await send({ v: 1, anon: anon(), items: [item({ fp })] }, env);
        expect(res.status).toBe(202);
        const n = await db.prepare('SELECT COUNT(*) AS n FROM crash_daily WHERE fp = ?').bind(fp).first<{ n: number }>();
        expect(Number(n?.n)).toBe(0);
    });

    it('開關打開：收；格式錯回 400', async () => {
        expect((await send({ v: 1, anon: anon(), items: [item()] })).status).toBe(202);
        expect((await send({ v: 1, anon: anon(), items: Array.from({ length: 11 }, () => item()) })).status).toBe(400);
    });

    it('資料庫壞了：照樣回 202，不影響主服務', async () => {
        const broken = { ...on, CRASH_DB: { prepare: () => { throw new Error('db down'); } } } as unknown as typeof env;
        expect((await send({ v: 1, anon: anon(), items: [item()] }, broken)).status).toBe(202);
        const health = await route(new Request('https://x/healthz'), broken, deps(new FakeClock()));
        expect(health.status).toBe(200);
    });

    it('查詢要營運權杖：沒帶或錯的回 401；對的回前 20 名', async () => {
        const q = (token?: string) => route(new Request('https://x/api/v1/ops/crash/top?ver=0.65.0', { headers: token ? { authorization: `Bearer ${token}` } : {} }), on, deps(new FakeClock()));
        expect((await q()).status).toBe(401);
        expect((await q('wrong')).status).toBe(401);
        const ok = await q('test-ops-token');
        expect(ok.status).toBe(200);
        const body = (await ok.json()) as { ok: boolean; result: { byCount: unknown[]; byDevices: unknown[] } };
        expect(body.ok).toBe(true);
        expect(body.result.byCount.length).toBeLessThanOrEqual(20);
    });

    it('沒設營運權杖時，查詢一律 401', async () => {
        const res = await route(new Request('https://x/api/v1/ops/crash/top?ver=0.65.0', { headers: { authorization: 'Bearer ' } }), { ...on, OPS_TOKEN: '' } as typeof env, deps(new FakeClock()));
        expect(res.status).toBe(401);
    });
});
