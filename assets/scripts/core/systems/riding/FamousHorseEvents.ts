// @spec-source → 騎術系統與馬廄規格書 §3（取得途徑）、§4.1（收服）；PROG-2-11518
/**
 * FamousHorseEvents — 名駒事件任務的純邏輯（不依賴 cc）
 *
 * 名駒只能由事件／任務取得，不進轉蛋。這裡負責：
 *   - 解析 data/riding/famous-horses.json（呼叫端傳入已讀取的物件）
 *   - 判斷事件是否觸發、能否開始、各步驟騎術門檻是否足夠
 *   - 收服判定（含保底：連續失敗達 pityEvery 次必收服）
 * 數值與步驟皆為暫定，程式不寫死；平衡由 PM 調整 JSON。
 *
 * Unity 對照：像一組 ScriptableObject 事件表 + 一個只算結果的狀態機，
 * 不直接改存檔，回傳新的進度物件由外層寫入。
 */

export type HorseEventStepKind = 'scout' | 'trial' | 'capture';

export interface HorseEventStep {
    readonly id: string;
    readonly kind: HorseEventStepKind;
    readonly riderTierMin: number;
    readonly textKey: string;
}

export interface HorseEventTrigger {
    readonly type: 'defeat_general' | 'quest';
    readonly targetId: string;
}

export interface HorseAcquireEvent {
    readonly id: string;
    readonly trigger: HorseEventTrigger;
    readonly riderTierMin: number;
    readonly capture: { readonly chance: number; readonly pityEvery: number };
    readonly steps: readonly HorseEventStep[];
}

export interface FamousHorseDef {
    readonly id: string;
    readonly nameKey: string;
    readonly name: string;
    /** 傳說文字的 i18n key；資料尚未補上時為 undefined，面板顯示空白 */
    readonly loreKey?: string;
    /** 數值仍為暫定，待 PM 定案 */
    readonly effectTentative: boolean;
    readonly bonus: Readonly<Record<string, number | boolean>>;
    readonly ultimate: string;
    readonly historicalRiders: readonly string[];
    readonly event: HorseAcquireEvent;
}

export interface FamousHorseData {
    readonly schemaVersion: number;
    readonly riderTierMin: number;
    readonly gachaAllowed: false;
    readonly horses: readonly FamousHorseDef[];
}

/** 事件進度：外層存檔用的純資料。 */
export interface HorseEventProgress {
    readonly horseId: string;
    readonly stepIndex: number;
    readonly failStreak: number;
    readonly status: 'active' | 'captured' | 'failed';
}

export type HorseEventStartResult =
    | { ok: true; progress: HorseEventProgress }
    | { ok: false; reason: 'already_owned' | 'rider_tier_too_low' | 'trigger_mismatch' };

/** 解析並驗證 famous-horses.json；格式錯誤直接丟出，避免壞資料進遊戲。 */
export function parseFamousHorseData(raw: unknown): FamousHorseData {
    const data = raw as FamousHorseData;
    if (!data || typeof data !== 'object' || !Array.isArray(data.horses)) {
        throw new Error('famous-horses: horses 陣列缺漏');
    }
    if (data.gachaAllowed !== false) throw new Error('famous-horses: 名駒不可進轉蛋（gachaAllowed 必須為 false）');
    const ids = new Set<string>();
    for (const horse of data.horses) {
        if (ids.has(horse.id)) throw new Error(`famous-horses: 馬匹 id 重複 ${horse.id}`);
        ids.add(horse.id);
        const steps: readonly HorseEventStep[] = horse.event?.steps ?? [];
        if (steps.length === 0) throw new Error(`famous-horses: ${horse.id} 沒有任務步驟`);
        const stepIds = new Set(steps.map((s: HorseEventStep) => s.id));
        if (stepIds.size !== steps.length) throw new Error(`famous-horses: ${horse.id} 步驟 id 重複`);
        if (steps[steps.length - 1].kind !== 'capture') throw new Error(`famous-horses: ${horse.id} 最後一步必須是收服`);
    }
    return data;
}

export function getFamousHorse(data: FamousHorseData, horseId: string): FamousHorseDef | undefined {
    return data.horses.find((h) => h.id === horseId);
}

/** 事件觸發條件：事實（擊敗某武將／完成某任務）是否符合 trigger。 */
export function matchesHorseTrigger(event: HorseAcquireEvent, fact: HorseEventTrigger): boolean {
    return event.trigger.type === fact.type && event.trigger.targetId === fact.targetId;
}

/** 開始事件：需騎術等級足夠、尚未擁有、且觸發條件相符。 */
export function startHorseEvent(
    horse: FamousHorseDef,
    fact: HorseEventTrigger,
    riderTier: number,
    ownedHorseIds: ReadonlySet<string>,
    priorFailStreak = 0,
): HorseEventStartResult {
    if (ownedHorseIds.has(horse.id)) return { ok: false, reason: 'already_owned' };
    if (!matchesHorseTrigger(horse.event, fact)) return { ok: false, reason: 'trigger_mismatch' };
    if (riderTier < horse.event.riderTierMin) return { ok: false, reason: 'rider_tier_too_low' };
    // 收服失敗次數跨次累計（保底），由外層傳入上次的 failStreak
    return { ok: true, progress: { horseId: horse.id, stepIndex: 0, failStreak: priorFailStreak, status: 'active' } };
}

/** 目前步驟的騎術門檻是否足夠。 */
export function canAttemptHorseStep(event: HorseAcquireEvent, progress: HorseEventProgress, riderTier: number): boolean {
    const step = event.steps[progress.stepIndex];
    return !!step && riderTier >= step.riderTierMin;
}

/**
 * 推進一步。stepPassed=false 時事件失敗（非收服步驟），進度標為 failed。
 * 收服步驟由 rollHorseCapture 決定結果，不走這裡。
 */
export function advanceHorseEvent(
    event: HorseAcquireEvent,
    progress: HorseEventProgress,
    stepPassed: boolean,
): HorseEventProgress {
    if (progress.status !== 'active') return progress;
    if (!stepPassed) return { ...progress, status: 'failed' };
    const next = progress.stepIndex + 1;
    return { ...progress, stepIndex: next };
}

export interface HorseCaptureRoll {
    readonly captured: boolean;
    readonly forced: boolean;
    readonly progress: HorseEventProgress;
}

/**
 * 收服判定。roll 為 [0,1) 的亂數由外層注入，方便測試。
 * 連續失敗達 pityEvery 次則必收服（forced=true）。
 */
export function rollHorseCapture(event: HorseAcquireEvent, progress: HorseEventProgress, roll: number): HorseCaptureRoll {
    const forced = progress.failStreak >= event.capture.pityEvery;
    const captured = forced || roll < event.capture.chance;
    const next: HorseEventProgress = captured
        ? { ...progress, status: 'captured', failStreak: 0 }
        : { ...progress, status: 'failed', failStreak: progress.failStreak + 1 };
    return { captured, forced, progress: next };
}
