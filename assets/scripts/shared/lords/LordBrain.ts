// @spec-source → 諸侯決策層規格 §一、§五
/**
 * LordBrain — 可以換掉的「腦袋」接口。換腦不改規則：回來的命令單一律再過執行層檢查。
 * 換季不可等待：呼叫端把全部諸侯一起送出（不可一家等完才送下一家），整季共用一個期限
 * （lord-brain.v1.json 的 seasonDeadlineMs）；期限到還沒回、丟錯、格式不對的那幾家改用本機規則。
 */
import type { LordSituation } from './LordSituation';
import type { LordBrainKind, LordOrderSheet } from './LordOrders';

export interface LordBrain {
    readonly kind: LordBrainKind;
    readonly version: string;
    decide(situation: LordSituation): Promise<LordOrderSheet>;
}

/** 本機規則腦：同步、不碰網路，任何情況都要回得出命令單 */
export interface LocalLordBrain extends LordBrain {
    readonly kind: 'local';
    decideNow(situation: LordSituation): LordOrderSheet;
}
