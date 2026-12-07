// @spec-source → 主戰場UI規格補充_v3.md (doc_ui_0003) v3-2 控制列 Auto／x2／⚙；PROG-2-1867
/**
 * BattleTimeScale — 戰場 x2 加速
 *
 * 引擎每幀呼叫 director.tick(dt)；把 dt 乘上倍率，動畫、tween、scheduleOnce 與 Spine 會一起加速，
 * 戰鬥規則與回合結算不受影響。離開戰場時一定要還原成 1，否則大廳也會跟著快轉。
 *
 * Unity 對照：Time.timeScale = 2，離開場景前設回 1。
 */
import { director } from 'cc';

export interface Tickable {
    tick(dt: number): void;
}

const originals = new WeakMap<Tickable, (dt: number) => void>();
let userScale = 1;
let paused = false;
// QA 專用（PROG-2-9405）：與玩家 x2 倍率相乘、與奧義暫停各自獨立；預設 1／false = 正式流程完全不受影響
let qaMultiplier = 1;
let qaFrozen = false;

/** 暫停時不能用 0（setTimeScale 會把 0 當成不合法而還原成 1），改用極小值讓 tween 與 scheduleOnce 等同凍結 */
export const BATTLE_PAUSE_SCALE = 0.0001;

/** 把 target.tick 的 dt 乘上倍率；倍率 1（或不合法）時還原成原本的 tick */
export function setTimeScale(target: Tickable, scale: number): number {
    const next = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const original = originals.get(target);
    if (next === 1) {
        if (original) {
            target.tick = original;
            originals.delete(target);
        }
        return 1;
    }
    const base = original ?? target.tick;
    if (!original) originals.set(target, base);
    target.tick = (dt: number) => base.call(target, dt * next);
    return next;
}

/**
 * 敵方回合播放倍率（PROG-2-9413，使用者 11/19 選定 1.5）：只加快敵方行動的播放，與玩家 x2、QA 倍率相乘。
 * 單挑等需要看清楚的演出期間由 phaseSuspended 暫時停用（回到玩家倍率）。
 */
export const ENEMY_TURN_PLAYBACK_SCALE = 1.5;
/** 切換倍率時，最多等移動中的單位走完多久（真實毫秒）；逾時照切，避免連續移動時永遠不換 */
export const PLAYBACK_SWITCH_DEFER_MAX_MS = 800;
// phaseTarget＝回合流程要的倍率、phaseScale＝目前實際生效的倍率；有單位正在移動時延後切換（見 resolvePhaseSwitch）
let phaseTarget = 1;
let phaseScale = 1;
let phaseSuspended: (() => boolean) | null = null;
let phaseBusy: (() => boolean) | null = null;
let phaseSwitchWaitStartedAt: number | null = null;

/**
 * 倍率切換要不要現在生效（PROG-2-10363）：整個 director 的 dt 乘倍率，移動 tween 中途切換會讓單位當場快 1.5 倍或慢 1.5 倍。
 * 沒有單位在移動就立刻切；有就等到停下，等超過 maxWaitMs 才硬切。純函式，方便測。
 */
export function resolvePhaseSwitch(busy: boolean, waitedMs: number, maxWaitMs: number): boolean {
    return !busy || waitedMs >= maxWaitMs;
}

function syncPhaseScale(): void {
    if (phaseScale === phaseTarget) { phaseSwitchWaitStartedAt = null; return; }
    const now = Date.now();
    phaseSwitchWaitStartedAt ??= now;
    if (resolvePhaseSwitch(phaseBusy?.() ?? false, now - phaseSwitchWaitStartedAt, PLAYBACK_SWITCH_DEFER_MAX_MS)) {
        phaseScale = phaseTarget;
        phaseSwitchWaitStartedAt = null;
    }
}

/** 當幀實際倍率：暫停／定格 > 玩家倍率 × QA 倍率 ×（敵方回合且沒被演出暫停時的 1.5） */
export function effectiveBattleScale(): number {
    if (paused || qaFrozen) return BATTLE_PAUSE_SCALE;
    syncPhaseScale();
    const phase = phaseScale !== 1 && !(phaseSuspended?.() ?? false) ? phaseScale : 1;
    return userScale * qaMultiplier * phase;
}

function applyBattleScale(): void {
    const target = director as unknown as Tickable;
    if (paused || qaFrozen || (phaseScale === 1 && phaseTarget === 1)) {
        setTimeScale(target, effectiveBattleScale());
        return;
    }
    // 敵方回合（或等待切換）：每幀重新判斷（單挑面板開關、移動停下都不必另外通知）
    const base = originals.get(target) ?? target.tick;
    if (!originals.has(target)) originals.set(target, base);
    target.tick = (dt: number) => base.call(target, dt * effectiveBattleScale());
}

/**
 * 進入／離開敵方回合（PROG-2-9413）。suspendWhile 回傳 true 的幀（例如單挑面板開著）不加速。
 * isMovementBusy（PROG-2-10363）：回傳 true 表示有單位正在移動，切換會延後到移動結束（或逾時）；不傳就立刻切。
 */
export function setEnemyTurnPlayback(active: boolean, suspendWhile: (() => boolean) | null = null, isMovementBusy: (() => boolean) | null = null): void {
    phaseTarget = active ? ENEMY_TURN_PLAYBACK_SCALE : 1;
    phaseSuspended = active ? suspendWhile : null;
    phaseBusy = isMovementBusy;
    phaseSwitchWaitStartedAt = null;
    // 只有「切換前後有單位在動」才需要延後；呼叫端沒給探針（含離開戰場的強制還原）一律立刻切
    if (!isMovementBusy) phaseScale = phaseTarget;
    applyBattleScale();
}

export function isEnemyTurnPlaybackActive(): boolean {
    return phaseTarget !== 1;
}

/** QA 慢動作倍率（0.05～1，呼叫端已夾值）；離開戰場呼叫 setBattleTimeScale(1) 也不會清掉，QA 倍率全程有效 */
export function setQaTimeMultiplier(multiplier: number): void {
    qaMultiplier = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
    applyBattleScale();
}

export function qaTimeMultiplier(): number {
    return qaMultiplier;
}

/** QA 定格／解除定格：和奧義暫停同機制（dt 乘極小值），畫面仍會照常繪製 */
export function setQaTimeFrozen(next: boolean): void {
    qaFrozen = next;
    applyBattleScale();
}

export function isQaTimeFrozen(): boolean {
    return qaFrozen;
}

/** 繞過倍率直接推進 target 一個 dt（QA step 用）；沒掛倍率時等同原本的 tick */
export function tickUnscaled(target: Tickable, dt: number): void {
    (originals.get(target) ?? target.tick).call(target, dt);
}

/** 對引擎 director 推進 dt 秒清單（不吃倍率與定格）；清單由 QaTimeScale.planStepSlices 算出 */
export function stepDirector(slices: readonly number[]): void {
    for (const dt of slices) tickUnscaled(director as unknown as Tickable, dt);
}

/** 戰場加速：作用在引擎 director 上；暫停中只記下倍率，恢復時才生效 */
export function setBattleTimeScale(scale: number): void {
    userScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
    applyBattleScale();
}

/**
 * 暫停／恢復戰場（奧義 cut-in 播放期間，Issue #2139）。
 * 動畫、tween、scheduleOnce 與 Spine 一起凍結，恢復後回到玩家原本選的倍率；
 * 疊層自己的時間請用真實時鐘，不要吃 dt。
 */
export function setBattlePaused(next: boolean): void {
    paused = next;
    applyBattleScale();
}

export function isBattlePaused(): boolean {
    return paused;
}

/** 玩家選的倍率（不受暫停影響） */
export function battleTimeScale(): number {
    return userScale;
}
