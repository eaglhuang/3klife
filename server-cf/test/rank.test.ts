/**
 * PROG-2-11676：全球排行（rank.begin／rank.submit、審核區、二次重演、季末快照）。
 * 規格：SRV-03（doc_spec_1611）第 3.2、5、6 章；SRV-06（doc_spec_1614）第 5.8 節。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 */
import { env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { RankBeginResponse, RankBoardResponse, RankSubmitResponse, TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { BATTLE_INPUT_LOG_VERSION, type BattleInputLog } from '../../assets/scripts/shared/battle/BattleInputLog';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { RANK_TICKET_TTL_MS, maxPlausibleKillScore, replayRankBattle, type RankRoster } from '../../assets/scripts/core/systems/RankReplay';
import { route, runScheduled } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { RANK_SEASON_KV_KEY, snapshotSeason } from '../src/rank/RankBoard';
import { FakeClock, deps, post, uniq } from './helpers';

type Body<T = unknown> = { ok: boolean; errorCode?: string; result: T };

function roster(): RankRoster {
    return {
        player: { general: { name: '關羽', str: 95, int: 75, lea: 95, currentHp: 900, maxHp: 1000 }, troops: [{ currentHp: 300, attack: 40, type: 'cavalry' }], fortressHp: 500 },
        enemy: { general: { name: '華雄', str: 90, int: 40, lea: 80, currentHp: 1000, maxHp: 1000 }, troops: [{ currentHp: 320, attack: 38, type: 'infantry' }], fortressHp: 500 },
    };
}

async function login(clock: FakeClock, linked = true): Promise<TokenPair> {
    const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
    let pair = ((await res.json()) as { result: TokenPair }).result;
    if (linked) {
        const l = await route(
            post('/api/v1/auth/link', { v: 1, provider: 'google', credential: `ok:${uniq('sub')}`, deviceId: 'x', platform: 'android' }, { authorization: `Bearer ${pair.accessToken}` }),
            env,
            deps(clock),
        );
        pair = ((await l.json()) as { result: TokenPair }).result;
    }
    return pair;
}

function stub(pair: TokenPair) {
    return env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId));
}

async function call<T>(clock: FakeClock, pair: TokenPair, path: string, body: Record<string, unknown>): Promise<Body<T>> {
    clock.advance(1_000);
    const res = await route(post(path, { v: 1, reqId: uniq('r'), ...body }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
    return (await res.json()) as Body<T>;
}

async function openSeason(clock: FakeClock, endsInMs = 30 * 24 * 3600_000): Promise<string> {
    const id = uniq('season');
    await env.HOT.put(RANK_SEASON_KV_KEY, JSON.stringify({ id, endsAt: clock.now() + endsInMs }));
    return id;
}

/** 每位玩家先關掉審核區（reviewTop 0、抽樣 0），要測審核時再個別打開 */
async function rig(pair: TokenPair, clock: FakeClock, policy: { reviewTop?: number; samplePercent?: number } = { reviewTop: 0, samplePercent: 0 }) {
    await runInDurableObject(stub(pair), async (inst: PlayerAuthority) => {
        inst.clock = clock;
        inst.rankPolicy = { ...inst.rankPolicy, ...policy };
    });
}

function logFor(begin: RankBeginResponse): BattleInputLog {
    return {
        v: BATTLE_INPUT_LOG_VERSION,
        battleId: begin.battleId,
        seed: begin.seed,
        configVer: begin.configVer,
        ruleVer: RULE_VER,
        steps: [{ tick: 0, side: 'player', action: 'deploy', lane: 1, unitId: 'spear-1' }, { tick: 5, side: 'player', action: 'auto' }],
    };
}

async function begin(clock: FakeClock, pair: TokenPair): Promise<RankBeginResponse> {
    const out = await call<RankBeginResponse>(clock, pair, '/api/v1/rank/begin', { board: 'kills', configVer: 'cfg-1', roster: roster() });
    expect(out.ok).toBe(true);
    return out.result;
}

async function submit(clock: FakeClock, pair: TokenPair, b: RankBeginResponse, over: Record<string, unknown> = {}) {
    const log = logFor(b);
    const local = replayRankBattle(log, roster());
    return call<RankSubmitResponse>(clock, pair, '/api/v1/rank/submit', {
        idemKey: uniq('idem'), battleId: b.battleId, inputLog: log, localResultHash: local.outcomeHash, localScore: local.score, ...over,
    });
}

async function boardRow(seasonId: string, playerId: string) {
    return env.DB.prepare('SELECT score, status, battle_id FROM leaderboard WHERE season_id = ? AND board = ? AND player_id = ?')
        .bind(seasonId, 'kills', playerId).first<{ score: number; status: string; battle_id: string }>();
}

async function anomalies(playerId: string, code: string): Promise<number> {
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM anomaly_log WHERE player_id = ? AND code = ?').bind(playerId, code).first<{ n: number }>();
    return row?.n ?? 0;
}

describe('POST /api/v1/rank/begin', () => {
    it('未綁帳號回 E795，不發戰票', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const guest = await login(clock, false);
        const out = await call(clock, guest, '/api/v1/rank/begin', { board: 'kills', configVer: 'cfg-1', roster: roster() });
        expect(out).toMatchObject({ ok: false, errorCode: 'E795' });
    });

    it('發一次性種子與 battleId，綁定陣容雜湊與 configVer，24 小時到期', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        expect(b.seed).toMatch(/^[0-9a-f]{64}$/);
        expect(b.battleId).toMatch(/^rb-[0-9a-f]{32}$/);
        expect(b.configVer).toBe('cfg-1');
        expect(b.ruleVer).toBe(RULE_VER);
        expect(b.rosterHash).toMatch(/^[0-9a-f]{64}$/);
        expect(b.expiresAt).toBe(clock.now() + RANK_TICKET_TTL_MS);
        const b2 = await begin(clock, pair);
        expect(b2.seed).not.toBe(b.seed);
    });

    it('榜名不對、陣容格式錯回 E001', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        expect(await call(clock, pair, '/api/v1/rank/begin', { board: 'charm', configVer: 'cfg-1', roster: roster() })).toMatchObject({ ok: false, errorCode: 'E001' });
        expect(await call(clock, pair, '/api/v1/rank/begin', { board: 'kills', configVer: 'cfg-1', roster: { player: 1 } })).toMatchObject({ ok: false, errorCode: 'E001' });
    });

    it('賽季已結束回 E753', async () => {
        const clock = new FakeClock();
        await openSeason(clock, -1);
        const pair = await login(clock);
        await rig(pair, clock);
        expect(await call(clock, pair, '/api/v1/rank/begin', { board: 'kills', configVer: 'cfg-1', roster: roster() })).toMatchObject({ ok: false, errorCode: 'E753' });
    });
});

describe('POST /api/v1/rank/submit', () => {
    it('重演一致：寫入排行（public），回伺服器分數與戰果雜湊', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        const out = await submit(clock, pair, b);
        const expected = replayRankBattle(logFor(b), roster());
        expect(out.ok).toBe(true);
        expect(out.errorCode).toBeUndefined();
        expect(out.result).toMatchObject({ score: expected.score, status: 'public', outcomeHash: expected.outcomeHash });
        expect(await boardRow(season, pair.playerId)).toMatchObject({ score: expected.score, status: 'public', battle_id: b.battleId });
    });

    it('同一張票不能交兩次；不存在或過期回 E751', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        expect((await submit(clock, pair, b)).ok).toBe(true);
        expect(await submit(clock, pair, b)).toMatchObject({ ok: false, errorCode: 'E751' });
        expect(await submit(clock, pair, { ...b, battleId: `rb-${'0'.repeat(32)}` })).toMatchObject({ ok: false, errorCode: 'E751' });
        // 過期：把戰票到期時間改到現在之前（存取權杖也有期限，不能直接把時鐘撥 24 小時）
        const late = await begin(clock, pair);
        await runInDurableObject(stub(pair), async (_inst: PlayerAuthority, state) => {
            state.storage.sql.exec('UPDATE rank_ticket SET expires_at = ? WHERE battle_id = ?', clock.now() - 1, late.battleId);
        });
        expect(await submit(clock, pair, late)).toMatchObject({ ok: false, errorCode: 'E751' });
    });

    it('同一個 idemKey 重送：原樣回傳，不重複處理', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        const idemKey = uniq('idem');
        const first = await submit(clock, pair, b, { idemKey });
        const again = await submit(clock, pair, b, { idemKey });
        expect(first.ok).toBe(true);
        expect(again.ok).toBe(true);
        expect(again.result).toEqual(first.result);
    });

    it('輸入紀錄的種子或 configVer 與戰票不符回 E751', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        const log = { ...logFor(b), seed: 'f'.repeat(64) };
        expect(await submit(clock, pair, b, { inputLog: log })).toMatchObject({ ok: false, errorCode: 'E751' });
        const b2 = await begin(clock, pair);
        expect(await submit(clock, pair, b2, { inputLog: { ...logFor(b2), configVer: 'cfg-x' } })).toMatchObject({ ok: false, errorCode: 'E751' });
    });

    it('本機戰果與伺服器重演不一致：回 E750、以伺服器為準、不寫分數、寫異常紀錄', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        const out = await submit(clock, pair, b, { localResultHash: '0'.repeat(64) });
        const expected = replayRankBattle(logFor(b), roster());
        expect(out).toMatchObject({ ok: true, errorCode: 'E750', result: { status: 'rejected', score: expected.score, outcomeHash: expected.outcomeHash } });
        expect(await boardRow(season, pair.playerId)).toBeNull();
        expect(await anomalies(pair.playerId, 'E750')).toBe(1);
    });

    it('宣稱分數超過依陣容算出的合理上限：回 E752、寫異常紀錄', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        const out = await submit(clock, pair, b, { localScore: maxPlausibleKillScore(roster()) + 1 });
        expect(out).toMatchObject({ ok: false, errorCode: 'E752' });
        expect(await boardRow(season, pair.playerId)).toBeNull();
        expect(await anomalies(pair.playerId, 'E752')).toBe(1);
    });

    it('輸入紀錄格式錯回 E001', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        expect(await submit(clock, pair, b, { inputLog: { v: 1 } })).toMatchObject({ ok: false, errorCode: 'E001' });
    });

    it('只保留最佳成績：較低的新分數不覆蓋', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock);
        const scores: number[] = [];
        for (let i = 0; i < 4; i++) {
            const b = await begin(clock, pair);
            const out = await submit(clock, pair, b);
            scores.push((out.result as RankSubmitResponse).score);
        }
        expect((await boardRow(season, pair.playerId))?.score).toBe(Math.max(...scores));
    });
});

describe('審核區與二次重演', () => {
    it('前段名次先進審核區（E754），DO alarm 二次重演一致後公開', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock, { reviewTop: 100, samplePercent: 0 });
        const b = await begin(clock, pair);
        const out = await submit(clock, pair, b);
        expect(out).toMatchObject({ ok: true, errorCode: 'E754', result: { status: 'review' } });
        expect((await boardRow(season, pair.playerId))?.status).toBe('review');
        expect(await runDurableObjectAlarm(stub(pair))).toBe(true);
        expect((await boardRow(season, pair.playerId))?.status).toBe('public');
    });

    it('二次重演不一致（存檔的輸入被竄改）：改成 rejected 並寫異常紀錄', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock, { reviewTop: 100, samplePercent: 0 });
        const b = await begin(clock, pair);
        await submit(clock, pair, b);
        await runInDurableObject(stub(pair), async (_inst: PlayerAuthority, state) => {
            state.storage.sql.exec('UPDATE rank_ticket SET result_hash = ? WHERE battle_id = ?', '1'.repeat(64), b.battleId);
        });
        await runDurableObjectAlarm(stub(pair));
        expect((await boardRow(season, pair.playerId))?.status).toBe('rejected');
        expect(await anomalies(pair.playerId, 'E750')).toBe(1);
    });

    it('抽樣：samplePercent 100 時一律進審核區', async () => {
        const clock = new FakeClock();
        await openSeason(clock);
        const pair = await login(clock);
        await rig(pair, clock, { reviewTop: 0, samplePercent: 100 });
        const b = await begin(clock, pair);
        expect(await submit(clock, pair, b)).toMatchObject({ errorCode: 'E754', result: { status: 'review' } });
    });
});

describe('GET /api/v1/rank/board 與季末快照', () => {
    async function getBoard(clock: FakeClock, pair: TokenPair, qs = 'board=kills&limit=10'): Promise<Body<RankBoardResponse>> {
        clock.advance(1_000);
        const res = await route(new Request(`https://api.test/api/v1/rank/board?${qs}`, { method: 'GET', headers: { authorization: `Bearer ${pair.accessToken}`, 'cf-connecting-ip': '203.0.113.9' } }), env, deps(clock));
        return (await res.json()) as Body<RankBoardResponse>;
    }

    it('只列公開名次，依分數由高到低；不回玩家 id 原文', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock);
        await env.DB.prepare('INSERT INTO leaderboard (season_id, board, player_id, score, battle_id, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?)')
            .bind(season, 'kills', 'p-a', 300, 'b1', 'public', 1, season, 'kills', 'p-b', 900, 'b2', 'review', 1, season, 'kills', 'p-c', 500, 'b3', 'public', 1).run();
        const pair = await login(clock, false);
        const out = await getBoard(clock, pair);
        expect(out.ok).toBe(true);
        expect(out.result.seasonId).toBe(season);
        expect(out.result.entries.map((e) => [e.rank, e.score])).toEqual([[1, 500], [2, 300]]);
        expect(JSON.stringify(out.result)).not.toContain('p-a');
        expect(out.result.entries[0].playerTag).toMatch(/^[0-9a-f]{12}$/);
    });

    it('季末快照：依公開分數存前 N 名；重跑不重複；之後交分數回 E753', async () => {
        const clock = new FakeClock();
        const season = await openSeason(clock, 60_000);
        const pair = await login(clock);
        await rig(pair, clock);
        const b = await begin(clock, pair);
        await submit(clock, pair, b);
        clock.advance(120_000);
        await runScheduled('0 3 * * *', env, { clock, googlePlay: undefined });
        const rows = await env.DB.prepare('SELECT rank, player_id, score FROM leaderboard_snapshot WHERE season_id = ? AND board = ? ORDER BY rank').bind(season, 'kills').all();
        expect(rows.results.length).toBe(1);
        expect(rows.results[0]).toMatchObject({ rank: 1, player_id: pair.playerId });
        expect(await snapshotSeason(env.DB, season, 'kills', 100, clock.now())).toMatchObject({ written: 0, alreadyTaken: true });
        expect(await submit(clock, pair, b)).toMatchObject({ ok: false, errorCode: 'E753' });
    });
});
