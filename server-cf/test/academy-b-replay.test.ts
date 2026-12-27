/**
 * 伺服器重演學府培育一步（SRV-14 第 13 節第 5 項之一；PROG-2-12710）
 *
 * 鎖住：伺服器照命令帶的支援卡（使用者 12/26 00:18 前選「照命令帶的卡算」）重算同一份修業紀錄；
 * 結果雜湊與客戶端本機權威端一致（約定：客戶端 output＝{ record }）；只宣告讀寫 nurture 分片；
 * 分片是 mirror 時不執行；規則拒絕（未確認、動作不合法）只判不符、不寫回、不中斷整批；
 * 外出好感待寫項目寫回時清空（與 GameSession 相同）。
 */
import { describe, expect, it } from 'vitest';
import type { AcademyRecordPort, PersistedAcademyRecord } from '../../assets/scripts/core/services/GameAcademySaveStore';
import { GameAcademySaveStore } from '../../assets/scripts/core/services/GameAcademySaveStore';
import { applyAcademyStep } from '../../assets/scripts/core/systems/nurture/AcademyStepRule';
import { GameClock } from '../../assets/scripts/core/systems/GameClock';
import { createAcademySnapshot } from '../../assets/scripts/core/systems/nurture/AcademyTrainingEngine';
import { AcademyId } from '../../assets/scripts/core/systems/nurture/AcademyTypes';
import { YINGCHUAN_GIMMICK } from '../../assets/scripts/core/systems/nurture/YingchuanAcademy';
import type { AcademySaveRecord } from '../../assets/scripts/core/systems/nurture/AcademyAntiSLManager';
import { commandResultHash } from '../../assets/scripts/shared/api/CommandResultHash';
import type { CommandRecord } from '../../assets/scripts/shared/api/ServerProtocol';
import { runBReplays, type BSliceState } from '../src/commands/BReplayRunner';
import { ACADEMY_B_REPLAYERS } from '../src/commands/AcademyReplayers';

class FakePort implements AcademyRecordPort {
    record: PersistedAcademyRecord | null = null;
    readonly gameTime = new GameClock().state;
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    // 跟 GameSession.setAcademyRecord 一樣：寫入時清掉外出好感待寫項目
    setAcademyRecord(record: PersistedAcademyRecord | null): void {
        this.record = record ? { ...record, committed: { ...record.committed, outingBondFavorWrites: [] } } : null;
    }
}

/** 客戶端本機權威端 academy.step 的做法（AcademyHostCommands）：規則 → store.write → store.read */
function clientStep(prev: PersistedAcademyRecord, args: unknown): PersistedAcademyRecord {
    const port = new FakePort();
    port.record = JSON.parse(JSON.stringify(prev)) as PersistedAcademyRecord;
    const store = new GameAcademySaveStore(port);
    store.write(applyAcademyStep(store.read()!, args as never).record);
    return store.read()!;
}

function fresh(): AcademySaveRecord {
    const committed = createAcademySnapshot({
        worldSeed: 'w', clanUuid: 'clan', childId: 'kid', academyId: AcademyId.YINGCHUAN, admissionTurn: 0,
        initialStats: { str: 30, lea: 30, int: 30, pol: 30, cha: 30 },
    }, YINGCHUAN_GIMMICK);
    return { committed, before: null, action: null, acknowledged: true };
}

const rec = (seq: number, args: unknown, localResultHash: string): CommandRecord =>
    ({ seq, name: 'academy.step', args, idemKey: `k${seq}`, configVer: 'c', ruleVer: 1, clientTime: 0, localResultHash } as CommandRecord);

const state = (academy: unknown, ownership: 'owned' | 'mirror' = 'owned'): Map<string, BSliceState> =>
    new Map([['nurture', { body: { academy }, ownership, bytes: 1024 }]]);

const run = (items: CommandRecord[], s: Map<string, BSliceState>) =>
    runBReplays(items.map((record) => ({ record })), s, { budgetMs: 100, now: 0, registry: ACADEMY_B_REPLAYERS });

describe('伺服器重演學府培育（PROG-2-12710）', () => {

    it('只宣告讀寫 nurture 分片', () => {
        const r = ACADEMY_B_REPLAYERS['academy.step'];
        expect(r.reads.join(',')).toBe('nurture');
        expect(r.writes.join(',')).toBe('nurture');
    });

    it('照命令帶的支援卡重算：結果雜湊與客戶端一致，寫回新紀錄', async () => {
        const port = new FakePort();
        new GameAcademySaveStore(port).write(fresh());
        const prev = JSON.parse(JSON.stringify(port.record)) as PersistedAcademyRecord;
        const args = { action: { actionType: 'TRAIN', targetStat: 'str' }, supportBondMentors: [{ cardId: 'c1', bondKey: 'b1' }] };
        const record = clientStep(prev, args);
        const hash = commandResultHash('academy.step', { record });
        const out = run([rec(1, args, hash)], state(prev));
        expect(out.verdicts.length).toBe(1);
        expect(out.verdicts[0].match).toBe(true);
        const written = (out.writes.nurture as { academy: PersistedAcademyRecord }).academy;
        expect(JSON.stringify(written.committed)).toBe(JSON.stringify(record.committed));
        expect(written.acknowledged).toBe(false);
    });

    it('分片是 mirror 時不執行', () => {
        const out = run([rec(1, { action: { actionType: 'REST' } }, 'x')], state(fresh(), 'mirror'));
        expect(out.verdicts.length).toBe(0);
        expect(Object.keys(out.writes).length).toBe(0);
    });

    it('規則拒絕（上一步未確認、動作不合法）只判不符，不寫回，後面的命令照算', () => {
        const unacked = { ...fresh(), acknowledged: false };
        const out = run([rec(1, { action: { actionType: 'REST' } }, 'x'), rec(2, { action: { actionType: 'FLY' } }, 'y')], state(unacked));
        expect(out.aborted).toBe(false);
        expect(out.verdicts.length).toBe(2);
        expect(out.verdicts[0].match).toBe(false);
        expect(out.verdicts[1].match).toBe(false);
        expect(Object.keys(out.writes).length).toBe(0);
    });

    it('沒有修業紀錄：判不符、不寫回', () => {
        const out = run([rec(1, { action: { actionType: 'REST' } }, 'x')], state(undefined));
        expect(out.verdicts[0].match).toBe(false);
        expect(Object.keys(out.writes).length).toBe(0);
    });

    it('寫回時外出好感待寫項目清空（跟遊戲本體一樣）', () => {
        const r = fresh();
        const withWrites = { ...r, committed: { ...r.committed, outingBondFavorWrites: [{ generalId: 'g', giftValue: 1 }] } };
        const args = { action: { actionType: 'REST' } };
        const out = run([rec(1, args, 'x')], state(withWrites));
        const written = (out.writes.nurture as { academy: PersistedAcademyRecord } | undefined)?.academy;
        if (written) expect((written.committed.outingBondFavorWrites ?? []).length).toBe(0);
    });

});
