/**
 * PROG-2-12723（草擬，尚未實作）：帳號已有進度時，伺服器拒收會弄丟較新進度的存檔。
 * 總PM 12/29 04:50 第 3 點：pristine 加遊戲編號與 progressSeq 倒退兩個都看；補三種情境測試：
 * 真的重新開局、離線玩很久再連線、兩台輪流玩，都不可弄丟較新的進度。
 * 遊戲編號＝存檔的 npcPlayerId；流水號＝progressSeq.n（cloud/v66-r41 SaveCarryFields）。
 * 先寫測試再實作（使用者 2026-12-13 規則）：目前紅燈是預期的。
 */
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '../../assets/scripts/shared/api/ApiProtocol';
import type { SavePullResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import { FakeClock, deps, post, uniq } from './helpers';

async function guest(clock: FakeClock): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    return ((await res.json()) as { result: TokenPair }).result;
}
async function call<T>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown> = {}) {
    clock.advance(2_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), clientTime: 0, ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as ApiResult<T>;
}
const save = (n: number, extra: Record<string, unknown> = {}) => ({ savedAt: n, npcPlayerId: 'g1', progressSeq: { n, at: `t${n}` }, roster: [{ id: 'guanyu' }], ...extra });
const upload = (clock: FakeClock, pair: TokenPair, snapshot: unknown) => call(clock, pair, '/api/v1/save/full', { cmd: 'save.full', args: { snapshot }, idemKey: uniq('s') });
const cloudSeq = async (clock: FakeClock, pair: TokenPair) => {
    const r = await call<SavePullResponse>(clock, pair, '/api/v1/save/pull');
    const s = (r.ok ? r.result.snapshot : null) as { npcPlayerId?: string; progressSeq?: { n: number } } | null;
    return `${s?.npcPlayerId}:${s?.progressSeq?.n}`;
};

async function withProgress(n = 10) {
    const clock = new FakeClock();
    const pair = await guest(clock);
    expect((await upload(clock, pair, save(n))).ok).toBe(true);
    return { clock, pair };
}

describe('有進度時拒收會弄丟較新進度的存檔（PROG-2-12723，草擬）', () => {
    it('真的重新開局（新遊戲編號、pristine）：拒收，雲端仍是較新的舊局', async () => {
        const { clock, pair } = await withProgress();
        const r = await upload(clock, pair, save(1, { npcPlayerId: 'g2', pristine: true }));
        expect(r.ok).toBe(false);
        expect(await cloudSeq(clock, pair)).toBe('g1:10');
    });

    it('同一局但標 pristine（剛開的新局蓋過來）：拒收', async () => {
        const { clock, pair } = await withProgress();
        expect((await upload(clock, pair, save(11, { pristine: true }))).ok).toBe(false);
        expect(await cloudSeq(clock, pair)).toBe('g1:10');
    });

    it('流水號倒退：拒收；離線玩很久再連線（流水號大很多）：照收', async () => {
        const { clock, pair } = await withProgress();
        expect((await upload(clock, pair, save(5))).ok).toBe(false);
        expect(await cloudSeq(clock, pair)).toBe('g1:10');
        expect((await upload(clock, pair, save(400))).ok).toBe(true);
        expect(await cloudSeq(clock, pair)).toBe('g1:400');
    });

    it('兩台輪流玩：舊的那台沒先接回就上傳被拒；接回後再玩就照收', async () => {
        const { clock, pair } = await withProgress();
        expect((await upload(clock, pair, save(11))).ok).toBe(true);
        expect((await upload(clock, pair, save(10))).ok).toBe(false);
        expect(await cloudSeq(clock, pair)).toBe('g1:11');
        expect((await upload(clock, pair, save(12))).ok).toBe(true);
        expect(await cloudSeq(clock, pair)).toBe('g1:12');
    });

    it('舊版客戶端（沒有流水號）照舊收，不被新規則擋', async () => {
        const clock = new FakeClock();
        const pair = await guest(clock);
        expect((await upload(clock, pair, { savedAt: 1, roster: [{ id: 'guanyu' }] })).ok).toBe(true);
        expect((await upload(clock, pair, { savedAt: 2, roster: [{ id: 'guanyu' }] })).ok).toBe(true);
    });
});
