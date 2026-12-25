/**
 * AcademyReplayers — 伺服器重演學府培育一步（SRV-14 第 6.3 節、第 13 節第 5 項；PROG-2-12710）。
 *
 * 跟本機權威端 academy.step 呼叫同一份純規則 applyAcademyStep，再經同一個 GameAcademySaveStore 寫入規則，
 * 所以同一筆命令兩邊算出同一份修業紀錄。支援卡照命令帶的算（使用者 12/26 00:18 前選「照命令帶的卡算」），
 * 只檢查格式；擁有權之後伺服器管卡片時再補。
 *
 * - 讀寫 nurture 分片（存檔頂層 nurture、academy）。
 * - output＝{ record }，與客戶端 academy.step 的結果同形，拿來比對 localResultHash。
 * - 規則拒絕或沒有修業紀錄：回 { rejected } 且不寫回，判不符；不丟例外，免得整批中斷。
 * - 寫回時清空外出好感待寫項目（遊戲本體 GameSession 在 setAcademyRecord 時做的事）；
 *   好感本身、學府占用、學期教官券由各自的命令或之後的卡處理。
 *
 * 是否真的執行由 B_SLICE_OWNERSHIP 決定：nurture 還是 mirror 時 runBReplays 不會跑它。
 */
import { applyAcademyStep, type AcademyStepArgs } from '../../../assets/scripts/core/systems/nurture/AcademyStepRule';
import { GameAcademySaveStore, normalizeAcademyRecord, type AcademyRecordPort, type PersistedAcademyRecord } from '../../../assets/scripts/core/services/GameAcademySaveStore';
import type { CommandRecord } from '../../../assets/scripts/shared/api/ServerProtocol';
import type { BReplayContext, BReplayer, BReplayStep } from './BReplayRunner';

const NURTURE = 'nurture';

class SlicePort implements AcademyRecordPort {
    constructor(public record: PersistedAcademyRecord | null) {}
    get gameTime(): PersistedAcademyRecord['frozenGameTime'] { return this.record!.frozenGameTime; }
    getAcademyRecord(): PersistedAcademyRecord | null { return this.record; }
    setAcademyRecord(record: PersistedAcademyRecord | null): void {
        this.record = record ? { ...record, committed: { ...record.committed, outingBondFavorWrites: [] } } : null;
    }
}

const reject = (code: string): BReplayStep => ({ output: { rejected: code }, sliceWrites: {} });

export const academyStepReplayer: BReplayer = {
    cpuMs: 1.0,
    reads: [NURTURE],
    writes: [NURTURE],
    apply(ctx: BReplayContext, record: CommandRecord): BReplayStep {
        const slice = ctx.slices.get(NURTURE);
        const body = slice && typeof slice === 'object' && !Array.isArray(slice) ? (slice as Record<string, unknown>) : {};
        // 跟客戶端一樣直接拿存著的紀錄（遊戲讀檔時已整理過）；壞的或沒有就拒絕
        if (!normalizeAcademyRecord(body.academy, undefined)) return reject('ACADEMY_NO_RECORD');
        const previous = JSON.parse(JSON.stringify(body.academy)) as PersistedAcademyRecord;
        const port = new SlicePort(previous);
        const store = new GameAcademySaveStore(port);
        let next: PersistedAcademyRecord;
        try {
            next = applyAcademyStep(previous, (record.args ?? {}) as unknown as AcademyStepArgs).record;
            store.write(next);
        } catch (error) {
            const code = error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : 'ACADEMY_ACTION_INVALID';
            return reject(code);
        }
        const out = store.read();
        return { output: { record: out }, sliceWrites: { [NURTURE]: { ...body, academy: out } } };
    },
};

/** 學府的有狀態重演器（登錄進 B_REPLAYERS 由之後的卡連同 nurture 升 owned 一起做） */
export const ACADEMY_B_REPLAYERS: Readonly<Record<string, BReplayer>> = Object.freeze({
    'academy.step': academyStepReplayer,
});
