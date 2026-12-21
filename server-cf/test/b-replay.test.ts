/**
 * PROG-2-12612：有狀態重演器介面（SRV-14 第 6.1、9.2 節；TC-SRV-BSAVE-08、09、10、14）。
 * 純函式測試：假的重演器在伺服器分片上執行，檢查宣告讀寫、CPU 分段、原子寫回、積壓上限。
 */
import { describe, expect, it } from 'vitest';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import type { CommandRecord } from '../../assets/scripts/shared/api/ServerProtocol';
import { runBReplays, type BReplayer, type BSliceState } from '../src/commands/BReplayRunner';

/** 假培育一步：讀 nurture 與該武將，str +1，nurture.step +1 */
const STEP: BReplayer = {
    cpuMs: 1.2,
    reads: ['nurture', 'roster:*'],
    writes: ['nurture', 'roster:*'],
    apply(ctx, record) {
        const id = String((record.args as { generalId: string }).generalId);
        const n = ctx.slices.get('nurture') as { step: number };
        const g = ctx.slices.get(`roster:${id}`) as { id: string; str: number };
        const ng = { ...g, str: g.str + 1 };
        const nn = { ...n, step: n.step + 1 };
        return { output: { str: ng.str, step: nn.step }, sliceWrites: { nurture: nn, [`roster:${id}`]: ng } };
    },
};

/** 偷讀未宣告的分片 */
const SNEAKY: BReplayer = {
    cpuMs: 1,
    reads: ['nurture'],
    writes: ['nurture'],
    apply(ctx) {
        ctx.slices.get('quests');
        return { output: {}, sliceWrites: {} };
    },
};

const BOOM: BReplayer = { cpuMs: 1, reads: ['nurture'], writes: ['nurture'], apply() { throw new Error('boom'); } };

/** 只寫 mirror 分片（quests） */
const QUEST: BReplayer = { cpuMs: 1, reads: ['quests'], writes: ['quests'], apply: () => ({ output: {}, sliceWrites: { quests: { done: true } } }) };

const registry = { 'academy.step': STEP, 'x.sneaky': SNEAKY, 'x.boom': BOOM, 'task.settle': QUEST };

function state(): Map<string, BSliceState> {
    return new Map<string, BSliceState>([
        ['nurture', { body: { step: 0 }, ownership: 'owned', bytes: 20 }],
        ['roster:guanyu', { body: { id: 'guanyu', str: 90 }, ownership: 'owned', bytes: 30 }],
        ['quests', { body: { done: false }, ownership: 'mirror', bytes: 20 }],
    ]);
}

let seq = 0;
function rec(name: string, args: Record<string, unknown>, output?: unknown): { record: CommandRecord } {
    seq += 1;
    return {
        record: {
            seq, name, args, clientTime: 0, ruleVer: 1, configVer: 'cfg', idemKey: `k${seq}`,
            ...(output !== undefined ? { localResultHash: commandResultHash(name, output) } : {}),
        } as unknown as CommandRecord,
    };
}

const opts = (extra: Partial<Parameters<typeof runBReplays>[2]> = {}) => ({ budgetMs: 6, now: 0, registry, ...extra });

describe('有狀態重演器（PROG-2-12612）', () => {
    it('TC-SRV-BSAVE-03 雛形：在伺服器分片上連續套用，比對摘要，寫回只含改過的 owned 分片', () => {
        const items = [rec('academy.step', { generalId: 'guanyu' }, { str: 91, step: 1 }), rec('academy.step', { generalId: 'guanyu' }, { str: 92, step: 2 })];
        const run = runBReplays(items, state(), opts());
        expect(run.verdicts.map((v) => v.match)).toEqual([true, true]);
        expect(run.writes).toEqual({ nurture: { step: 2 }, 'roster:guanyu': { id: 'guanyu', str: 92 } });
        expect(run.lastSeq).toBe(items[1].record.seq);
        expect(run.pending).toEqual([]);
    });

    it('改包把成長加倍：摘要對不上記 E700，伺服器分片照伺服器算的推進', () => {
        const items = [rec('academy.step', { generalId: 'guanyu' }, { str: 92, step: 1 })];
        const run = runBReplays(items, state(), opts());
        expect(run.verdicts[0].match).toBe(false);
        expect(run.writes['roster:guanyu']).toEqual({ id: 'guanyu', str: 91 });
    });

    it('TC-SRV-BSAVE-08：超過預算從那筆起寫 owned 分片的命令標 pending；只寫 mirror 的不受影響', () => {
        const items = [
            rec('academy.step', { generalId: 'guanyu' }, { str: 91, step: 1 }),
            rec('academy.step', { generalId: 'guanyu' }, { str: 92, step: 2 }),
            rec('task.settle', {}, {}),
            rec('academy.step', { generalId: 'guanyu' }, { str: 93, step: 3 }),
        ];
        const run = runBReplays(items, state(), opts({ budgetMs: 2 }));
        expect(run.verdicts.map((v) => v.seq)).toEqual([items[0].record.seq]);
        expect(run.pending).toEqual([items[1].record.seq, items[3].record.seq]);
        expect(run.writes).toEqual({ nurture: { step: 1 }, 'roster:guanyu': { id: 'guanyu', str: 91 } });
        // 接著跑（alarm）：從分段後的狀態繼續，結果與一次跑完相同
        const after = state();
        for (const [k, body] of Object.entries(run.writes)) after.set(k, { ...after.get(k)!, body });
        const rest = runBReplays([items[1], items[3]], after, opts());
        const once = runBReplays(items, state(), opts({ budgetMs: 100 }));
        expect({ ...run.writes, ...rest.writes }).toEqual(once.writes);
    });

    it('TC-SRV-BSAVE-09：分段中途丟例外，整段不寫回', () => {
        const items = [rec('academy.step', { generalId: 'guanyu' }, { str: 91, step: 1 }), rec('x.boom', {})];
        const run = runBReplays(items, state(), opts());
        expect(run.aborted).toBe(true);
        expect(run.writes).toEqual({});
        expect(run.lastSeq).toBeNull();
    });

    it('TC-SRV-BSAVE-10：讀未宣告的分片記 E713，該筆只記錄、不寫回，後面照跑', () => {
        const items = [rec('x.sneaky', {}, {}), rec('academy.step', { generalId: 'guanyu' }, { str: 91, step: 1 })];
        const run = runBReplays(items, state(), opts());
        expect(run.anomalies.map((a) => a.code)).toEqual(['E713']);
        expect(run.verdicts.map((v) => v.name)).toEqual(['academy.step']);
        expect(run.writes['roster:guanyu']).toEqual({ id: 'guanyu', str: 91 });
    });

    it('寫到 mirror 分片的命令不在伺服器執行（只記錄）', () => {
        const run = runBReplays([rec('task.settle', {}, {})], state(), opts());
        expect(run.verdicts).toEqual([]);
        expect(run.writes).toEqual({});
    });

    it('TC-SRV-BSAVE-14：積壓超過上限記 E716、暫停重演、owned 分片降 mirror', () => {
        const items = [rec('academy.step', { generalId: 'guanyu' }, { str: 91, step: 1 }), rec('academy.step', { generalId: 'guanyu' }, { str: 92, step: 2 })];
        const run = runBReplays(items, state(), opts({ budgetMs: 0, pendingBefore: 499, backlogMax: 500 }));
        expect(run.anomalies.map((a) => a.code)).toEqual(['E716']);
        expect(run.pending).toEqual([]);
        expect(run.demote.sort()).toEqual(['nurture', 'roster:guanyu']);
        expect(run.writes).toEqual({});
    });
});
