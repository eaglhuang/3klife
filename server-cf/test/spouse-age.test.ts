/**
 * PROG-2-12717：提親未滿 18 歲，伺服器也擋（總PM 12/27 23:20 第 4 件；使用者 12/27 22:31「開草稿並拿掉 45」）。
 * 先寫測試再實作（使用者 2026-12-13 規則）。
 * - 共用規則 spouseAgeRejectCode：結緣（bond）納配偶時，對象年齡已知且未滿 18 → 回 E364。
 * - 年齡不明不在伺服器擋（舊存檔可能沒上傳名冊）；客戶端本來就把不明當未成年。
 * - 伺服器的命令裁決收這個檢查，擋下的那筆標 rejected。
 */
import { env, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { TokenPair } from '../../assets/scripts/shared/api/ServerProtocol';
import { route } from '../src/worker';
import type { PlayerAuthority } from '../src/do/PlayerAuthority';
import { SqlBStateStore } from '../src/do/BStateStore';
import { FakeClock, deps, post, uniq } from './helpers';
import type { CommandRecord } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { ADULT_ONLY_AGE, isAdultAge, spouseAgeRejectCode } from '../../assets/scripts/shared/AdultAge';
import { DEFAULT_COMMAND_POLICY, judgeBatch } from '../src/commands/BatchJudge';

const enroll = (seq: number, args: Record<string, unknown>): CommandRecord => ({
    seq, name: 'family.enrollSpouse', args, idemKey: `k${seq}`, configVer: 'cfg-1', ruleVer: RULE_VER, clientTime: 0,
});
const ages: Record<string, number> = { kid: 16, adult: 18 };
const ageOf = (id: string): number | undefined => ages[id];

describe('提親年齡（共用規則與伺服器）', () => {
    it('滿 18 才算成年；年齡不明不算', () => {
        expect(ADULT_ONLY_AGE).toBe(18);
        expect(isAdultAge(17)).toBe(false);
        expect(isAdultAge(18)).toBe(true);
        expect(isAdultAge(undefined)).toBe(false);
        expect(isAdultAge(Number.NaN)).toBe(false);
    });

    it('結緣納未滿 18 的對象回 E364；滿 18 或年齡不明不擋；其他命令不管', () => {
        expect(spouseAgeRejectCode(enroll(1, { source: 'bond', generalId: 'kid' }), ageOf)).toBe('E364');
        expect(spouseAgeRejectCode(enroll(1, { source: 'bond', generalId: 'adult' }), ageOf)).toBeUndefined();
        expect(spouseAgeRejectCode(enroll(1, { source: 'bond', generalId: 'nobody' }), ageOf)).toBeUndefined();
        expect(spouseAgeRejectCode(enroll(1, { source: 'matchmaker', pick: 0 }), ageOf)).toBeUndefined();
        expect(spouseAgeRejectCode({ ...enroll(1, {}), name: 'wallet.earn' }, ageOf)).toBeUndefined();
    });

    it('伺服器裁決：擋下的那筆標 rejected、理由 E364，其他照收', () => {
        const out = judgeBatch({
            commands: [enroll(1, { source: 'bond', generalId: 'adult' }), enroll(2, { source: 'bond', generalId: 'kid' })],
            ackedSeq: 0, credit: {}, policy: DEFAULT_COMMAND_POLICY,
            ruleCheckOf: (r) => spouseAgeRejectCode(r, ageOf),
        });
        expect(out.rows.map((r) => [r.seq, r.status, r.reason ?? null])).toEqual([[1, 'logged', null], [2, 'rejected', 'E364']]);
        expect(out.ackSeq).toBe(2);
    });

    it('伺服器端到端：名冊裡 16 歲的對象，結緣提親那筆被拒；20 歲照收', async () => {
        const clock = new FakeClock();
        const res = await route(post('/api/v1/auth/guest', { v: 1, deviceId: uniq('dev'), platform: 'android', clientVersion: '1' }, { 'cf-connecting-ip': uniq('ip') }), env, deps(clock));
        const pair = ((await res.json()) as { result: TokenPair }).result;
        const stub = env.PLAYER_AUTHORITY.get(env.PLAYER_AUTHORITY.idFromName(pair.playerId)) as DurableObjectStub<PlayerAuthority>;
        await runInDurableObject(stub, async (inst: PlayerAuthority, state) => {
            inst.clock = clock;
            new SqlBStateStore(state.storage.sql).apply({ roster: [{ id: 'kid', age: 16 }, { id: 'grown', age: 20 }] }, 0, RULE_VER, 0);
        });
        clock.advance(1_000);
        const cmds = [enroll(1, { source: 'bond', generalId: 'grown' }), enroll(2, { source: 'bond', generalId: 'kid' })];
        await route(post('/api/v1/commands', { v: 1, reqId: uniq('r'), baseRev: 0, fromSeq: 1, commands: cmds, have: {} }, { authorization: `Bearer ${pair.accessToken}` }), env, deps(clock));
        await runInDurableObject(stub, async (_i, state) => {
            const rows = state.storage.sql.exec<{ seq: number; status: string; reason: string | null }>('SELECT seq, status, reason FROM command_log ORDER BY seq').toArray();
            expect(rows.map((r) => [r.seq, r.status, r.reason])).toEqual([[1, 'logged', null], [2, 'rejected', 'E364']]);
        });
    });
});
