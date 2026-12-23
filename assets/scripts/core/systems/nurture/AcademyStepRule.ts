// @spec-source → 伺服器B級存檔與重演規格書 (doc_spec_1654) §6.3 培育要先命令化、§13 第 4 項；PROG-2-12700
/**
 * AcademyStepRule — 學府培育「一步」的純規則（不依賴 cc、不碰存檔後端）。
 *
 * (修業紀錄, {動作, 本次上場支援卡}) → (新紀錄, 本步羈絆事件, 勁敵比分)。
 * 本機權威端 academy.step 與伺服器重演器呼叫同一份，所以同一筆命令兩邊算出同一份紀錄。
 *
 * 一步＝三段，順序與原本畫面端 act() 一致（使用者 2026-12-22 選 A：附加結算搬進規則）：
 *   1. 引擎結算動作（resolveAcademyAction，種子在快照裡，確定性）；
 *   2. 期中、期末當回合贏了勁敵 → 回合記進 rivalWinTurns；
 *   3. 支援卡羈絆事件鏈到期 → 加屬性、加羈絆、記已播。
 * 紀錄上的其他欄位（入學時鐘、導覽進度、借卡帳）原樣保留。
 *
 * Unity 對照：像一支純 C# 的 static Step(state, input)，MonoBehaviour 只負責把結果演出來。
 */
import { resolveAcademyAction } from './AcademyTrainingEngine';
import type { AcademyActionPayload, AcademyStateSnapshot, IAcademyGimmickHandler } from './AcademyTypes';
import type { AcademySaveRecord } from './AcademyAntiSLManager';
import { rivalResultOf, withRivalWinRecorded, type AcademyRivalResult } from './AcademyRival';
import {
    ACADEMY_SUPPORT_BOND_CONFIG, settleSupportBondStep,
    type AcademySupportBondConfig, type BondChainStep, type SupportBondMentor,
} from './AcademySupportBondChain';
import { YINGCHUAN_GIMMICK } from './YingchuanAcademy';

/** academy.step 的參數：本步動作與本次上場的支援卡（入學時決定，畫面端帶上） */
export interface AcademyStepArgs {
    action: AcademyActionPayload;
    supportBondMentors?: readonly SupportBondMentor[];
}

export interface AcademyStepOutput<R extends AcademySaveRecord = AcademySaveRecord> {
    record: R;
    bondSteps: readonly BondChainStep[];
    rival: AcademyRivalResult | null;
}

export type AcademyStepRejectCode = 'ACADEMY_NOT_ACKNOWLEDGED' | 'ACADEMY_ACTION_INVALID';

/** 規則拒絕：code 對應 API_ERRORS 的鍵 */
export class AcademyStepRejected extends Error {
    constructor(public readonly code: AcademyStepRejectCode, message: string) { super(message); }
}

const ACTION_TYPES: readonly string[] = ['TRAIN', 'REST', 'OUTING', 'RECUPERATE', 'GIMMICK_INTERACT', 'RESOLVE_INTERRUPT'];
const ACTION_KEYS: readonly string[] = ['actionType', 'targetStat', 'selectedOptionId'];

function validAction(action: unknown): action is AcademyActionPayload {
    if (!action || typeof action !== 'object' || Array.isArray(action)) return false;
    const a = action as Record<string, unknown>;
    if (Object.keys(a).some((k) => ACTION_KEYS.indexOf(k) < 0)) return false;
    if (typeof a.actionType !== 'string' || ACTION_TYPES.indexOf(a.actionType) < 0) return false;
    if (a.targetStat !== undefined && typeof a.targetStat !== 'string') return false;
    if (a.selectedOptionId !== undefined && typeof a.selectedOptionId !== 'string') return false;
    return true;
}

function validMentors(list: unknown): list is readonly SupportBondMentor[] {
    if (list === undefined) return true;
    return Array.isArray(list) && list.every((m) => !!m && typeof m === 'object'
        && typeof (m as SupportBondMentor).cardId === 'string' && typeof (m as SupportBondMentor).bondKey === 'string');
}

/** 動作與參數形狀檢查（命令處理器先擋，規則本身也擋） */
export function assertAcademyStepArgs(args: Readonly<AcademyStepArgs>): void {
    if (!validAction(args.action)) throw new AcademyStepRejected('ACADEMY_ACTION_INVALID', '學府動作格式不合法');
    if (!validMentors(args.supportBondMentors)) throw new AcademyStepRejected('ACADEMY_ACTION_INVALID', '支援卡參數格式不合法');
}

/**
 * 走一步。上一步還沒確認（acknowledged=false）要先確認或復原，拒絕；動作不合法拒絕；
 * 引擎本身拒絕（例如精力不足、狀態不允許）時原樣拋出引擎的錯誤。不改傳入物件。
 */
export function applyAcademyStep<R extends AcademySaveRecord>(
    record: Readonly<R>,
    args: Readonly<AcademyStepArgs>,
    bondConfig: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG,
    gimmick: IAcademyGimmickHandler = YINGCHUAN_GIMMICK,
): AcademyStepOutput<R> {
    assertAcademyStepArgs(args);
    if (!record.acknowledged) throw new AcademyStepRejected('ACADEMY_NOT_ACKNOWLEDGED', '上一個動作尚未確認');
    const before = record.committed;
    let next: AcademyStateSnapshot = resolveAcademyAction(before, args.action, gimmick);
    const rival = rivalResultOf(before, next);
    next = withRivalWinRecorded(next, rival);
    const bonded = settleSupportBondStep(next, args.supportBondMentors ?? [], bondConfig);
    next = bonded.snapshot;
    const out = JSON.parse(JSON.stringify({ ...record, committed: next, before, action: args.action, acknowledged: false })) as R;
    return { record: out, bondSteps: bonded.steps, rival };
}
