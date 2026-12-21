/**
 * PROG-2-12551：季末食物換糧草 food.toGrain 由伺服器查範圍與上限（使用者 12/20 選 B）。
 * 匯率照季節兌換表重算、每種食物一季最多 999 件、同一季只能一筆；對不上或超過都記 E700。每筆都重演。
 */
import { describe, expect, it } from 'vitest';
import type { CommandRecord } from '../../assets/scripts/shared/api/ServerProtocol';
import { RULE_VER } from '../../assets/scripts/shared/api/RuleVersion';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import { foodToGrainOutput } from '../../assets/scripts/core/economy/FoodGrainRecord';
import { DEFAULT_REPLAY_POLICY, REPLAYERS, emptyReplayContext, runReplays } from '../src/commands/ReplayRunner';

const ARGS = { season: 9, endedSeason: 1, lines: [{ goodId: 'good_fishing', count: 3 }] };

function rec(seq: number, args: Record<string, unknown>, over: Partial<CommandRecord> = {}): CommandRecord {
    return {
        seq, name: 'food.toGrain', args, idemKey: `f-${seq}`, configVer: 'cv', ruleVer: RULE_VER, clientTime: 0,
        localResultHash: commandResultHash('food.toGrain', foodToGrainOutput(args)), ...over,
    };
}

describe('food.toGrain 重演器（PROG-2-12551）', () => {
    it('登錄在重演清單、列為必重演', () => {
        expect(REPLAYERS['food.toGrain']).toBeDefined();
        expect(DEFAULT_REPLAY_POLICY.mustReplay).toContain('food.toGrain');
    });

    it('誠實紀錄對得上；自報較高糧草（改摘要）記不一致；同一季第二筆丟錯', () => {
        const ctx = emptyReplayContext();
        const forged = { ...rec(2, { ...ARGS, season: 10 }), localResultHash: commandResultHash('food.toGrain', { ...foodToGrainOutput({ ...ARGS, season: 10 }), grain: 9999 }) };
        const run = runReplays([{ record: rec(1, ARGS) }, { record: forged }, { record: rec(3, ARGS) }], 100, REPLAYERS, ctx);
        expect(run.verdicts.map(v => v.match)).toEqual([true, false, false]);
        expect(run.verdicts[2].serverHash).toBe('invalid');
    });

    it('超過單項上限、非食物丟錯', () => {
        const r = REPLAYERS['food.toGrain'];
        expect(() => r.replay({ ...rec(1, ARGS), args: { ...ARGS, lines: [{ goodId: 'good_fishing', count: 1000 }] } }, undefined, emptyReplayContext())).toThrow();
        expect(() => r.replay({ ...rec(1, ARGS), args: { ...ARGS, lines: [{ goodId: 'good_smithing', count: 1 }] } }, undefined, emptyReplayContext())).toThrow();
    });
});
