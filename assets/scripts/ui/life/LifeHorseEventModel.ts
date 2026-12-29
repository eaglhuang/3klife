// @spec-source → 騎術系統與馬廄規格書 §3、§4.1；PROG-2-11944
/**
 * LifeHorseEventModel — 生活圈馬市「名駒事件」面板的流程邏輯（純邏輯，不依賴 cc）
 *
 * 判定全走 core/systems/riding/FamousHorseEvents；這裡只管「挑哪匹馬、每按一次推進一步」。
 * 事實（擊敗某武將／完成某任務）由呼叫端傳入；沒有事實就沒有線索（名駒只走事件任務，不能直接買）。
 * 馬廄存檔尚未接共通 API：收服結果只在面板內顯示（待馬廄存檔卡）。
 */
import {
    advanceHorseEvent, canAttemptHorseStep, rollHorseCapture, startHorseEvent,
} from '../../core/systems/riding/FamousHorseEvents';
import type {
    FamousHorseData, FamousHorseDef, HorseEventProgress, HorseEventStep, HorseEventTrigger,
} from '../../core/systems/riding/FamousHorseEvents';
import type { CaptureFamousHorseReason } from '../../core/systems/riding/HorseStable';

/** 收服失敗的提示：鍵 → 缺譯時的中文備援（四語由翻譯管理員補，見 i18n-requests） */
const CAPTURE_HINT: Record<Exclude<CaptureFamousHorseReason, 'ok'>, [string, string]> = {
    already_owned: ['life.horse.capture_owned', '這匹名駒已在馬廄裡，不必再收。'],
    not_found: ['life.horse.capture_missing', '這次沒能把牠收進馬廄。'],
};

/** 收服結果轉成一句提示；成功回 null（不提示）。t 缺譯時回傳鍵名，這裡退回中文。 */
export function captureHorseFeedback(reason: CaptureFamousHorseReason, t: (key: string) => string): string | null {
    if (reason === 'ok') return null;
    const [key, zh] = CAPTURE_HINT[reason];
    const v = t(key);
    return v === key ? zh : v;
}

export type HorseQuestStatus = 'none' | 'running' | 'captured' | 'failed';

export interface HorseQuestState {
    status: HorseQuestStatus;
    horse: FamousHorseDef | null;
    progress: HorseEventProgress | null;
    /** 目前要做的步驟；結束或無線索為 null */
    step: HorseEventStep | null;
    /** 無線索時的原因（騎術不足等）；其餘為 null */
    reason: string | null;
    riderTier: number;
}

const NONE: HorseQuestState = { status: 'none', horse: null, progress: null, step: null, reason: null, riderTier: 0 };

/** 挑第一匹「有符合事實、尚未擁有」的馬並開始事件；全不符回 none。騎術不足時帶 reason。 */
export function beginHorseQuest(
    data: FamousHorseData, facts: readonly HorseEventTrigger[], riderTier: number, owned: ReadonlySet<string>,
): HorseQuestState {
    let blockedReason: string | null = null;
    for (const horse of data.horses) {
        for (const fact of facts) {
            const r = startHorseEvent(horse, fact, riderTier, owned);
            if (r.ok) {
                return { status: 'running', horse, progress: r.progress, step: horse.event.steps[0], reason: null, riderTier };
            }
            if (r.reason === 'rider_tier_too_low') blockedReason = r.reason;
        }
    }
    return { ...NONE, reason: blockedReason, riderTier };
}

/** QA 用：把每匹馬自己的觸發條件都當成已達成 */
export function allHorseFacts(data: FamousHorseData): HorseEventTrigger[] {
    return data.horses.map((h) => h.event.trigger);
}

/** 推進一步：收服步驟擲收服，其餘步驟看騎術門檻；失敗即結束 */
export function stepHorseQuest(s: HorseQuestState, rnd: () => number): HorseQuestState {
    if (s.status !== 'running' || !s.horse || !s.progress || !s.step) return s;
    const ev = s.horse.event;
    if (s.step.kind === 'capture') {
        const r = rollHorseCapture(ev, s.progress, rnd());
        return { ...s, progress: r.progress, step: null, status: r.captured ? 'captured' : 'failed' };
    }
    const passed = canAttemptHorseStep(ev, s.progress, s.riderTier);
    const progress = advanceHorseEvent(ev, s.progress, passed);
    if (progress.status === 'failed') return { ...s, progress, step: null, status: 'failed' };
    return { ...s, progress, step: ev.steps[progress.stepIndex] ?? null };
}
