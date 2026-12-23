/**
 * LifeLordStepIn — 主公插手兩人吵架：三選一的純邏輯與版面（不 import cc、不放中文字串）。
 *
 * - 選項：stop＝勸架、watch＝看戲（預設，約 8 秒沒選就是它）、fan＝搧風點火。
 * - 同一對每季最多問一次（記憶體內，不進存檔）。
 * - applyLordChoice 只改這一件吵架的結果與台詞；好感仍走既有的每季上限（stop 不套吵架好感）。
 * - layoutLordChoice：三顆大按鈕的位置，座標同畫布（原點在中心、Rect 的 x、y 為左下角），
 *   直橫式都不超出畫面，也不與 avoid（找人鈕等）重疊；放不下回 fits＝false，就不問、照常演。
 */
import type { LifeHappeningOutcome } from '../../core/life/LifeHappening';
import type { StoryPlan } from '../../core/life/LifeStoryPlanner';
import type { Rect } from './LifeFindButtonLayout';
import { unitOf } from './LifeFindButtonLayout';

export const LORD_CHOICES = ['stop', 'watch', 'fan'] as const;
export type LordChoice = typeof LORD_CHOICES[number];

/** 沒選就當看戲的秒數（只在看著時計） */
export const LORD_CHOICE_SEC = 8;

/** 同一對、同一季的問答鍵（兩人順序不分） */
export function lordAskKey(a: string, b: string, season: number): string {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    return `${lo}\u0001${hi}\u0001${season}`;
}

/** 這次吵架要不要問主公：只有吵架、有對象、這一對這一季還沒問過、而且版面放得下 */
export function shouldAskLord(
    asked: Readonly<Record<string, boolean>>,
    actorId: string,
    targetId: string | null,
    season: number,
    kind: string,
    layoutFits: boolean,
): boolean {
    if (kind !== 'quarrel' || targetId === null || targetId === actorId) return false;
    if (!layoutFits) return false;
    return !Object.prototype.hasOwnProperty.call(asked, lordAskKey(actorId, targetId, season));
}

/** 主公選擇對應到 lord_step_in 事件的結果：勸成＝順利、看戲＝平、搧風＝搞砸 */
export function lordEventOutcome(choice: LordChoice): LifeHappeningOutcome {
    if (choice === 'stop') return 'success';
    if (choice === 'fan') return 'fail';
    return 'even';
}

/**
 * 套用主公選擇到吵架這件事的計畫（回傳新的 plan，不改原物件）。
 * watch：原樣。stop：吵架結果改成平、不套吵架好感、台詞換成勸架版。fan：結果改成搞砸、台詞換成搧風版（好感照既有規則，有每季上限）。
 */
export function applyLordChoice(plan: StoryPlan, choice: LordChoice): StoryPlan {
    if (choice === 'watch') return plan;
    // 台詞句號沿用原本那句（.0／.1），只換成主公版的鍵
    const variant = (key: string): number => (key.endsWith('.1') ? 1 : 0);
    const hasTarget = plan.input.targetId !== null && plan.lineKeys.target !== null;
    return {
        ...plan,
        input: { ...plan.input, outcome: choice === 'stop' ? 'even' : 'fail' },
        affinityActionId: choice === 'stop' ? null : plan.affinityActionId,
        lineKeys: {
            actor: `life.lord.${choice}.actor.${variant(plan.lineKeys.actor)}`,
            target: hasTarget && plan.lineKeys.target !== null ? `life.lord.${choice}.target.${variant(plan.lineKeys.target)}` : null,
        },
    };
}

/** 主公插手版面：三顆按鈕 + 上方一行標題 */
export interface LordChoiceLayout {
    panel: Rect;
    /** 順序同 LORD_CHOICES：stop、watch、fan */
    buttons: Rect[];
    fits: boolean;
}

const BTN_W = 104;
const BTN_H = 96;
const BTN_GAP = 8;
const TITLE_H = 26;
const PAD = 8;
const MARGIN = 12;
const STEP = 8;

function overlaps(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function insideCanvas(r: Rect, w: number, h: number): boolean {
    return r.x >= -w / 2 && r.y >= -h / 2 && r.x + r.w <= w / 2 && r.y + r.h <= h / 2;
}

export function layoutLordChoice(w: number, h: number, avoid: readonly Rect[] = []): LordChoiceLayout {
    const u0 = unitOf(w, h);
    const natW = (3 * BTN_W + 2 * BTN_GAP + 2 * PAD);
    // 太窄時整組等比縮小，保證左右不超出
    const k = Math.min(1, (w - 2 * MARGIN * u0) / (natW * u0));
    const u = u0 * k;
    const bw = BTN_W * u;
    const bh = BTN_H * u;
    const gap = BTN_GAP * u;
    const pad = PAD * u;
    const pw = natW * u;
    const ph = TITLE_H * u + bh + 2 * pad;
    const step = STEP * u;
    const left = -pw / 2;
    const top = h / 2 - MARGIN * u0;
    for (let y = top - ph; y >= -h / 2 + MARGIN * u0; y -= step) {
        const panel: Rect = { x: left, y, w: pw, h: ph };
        if (!insideCanvas(panel, w, h)) continue;
        let hit = false;
        for (let i = 0; i < avoid.length; i++) {
            if (overlaps(panel, avoid[i])) { hit = true; break; }
        }
        if (hit) continue;
        const buttons: Rect[] = [];
        for (let i = 0; i < 3; i++) {
            buttons.push({ x: left + pad + i * (bw + gap), y: y + pad, w: bw, h: bh });
        }
        return { panel, buttons, fits: true };
    }
    const fallback: Rect = { x: left, y: -h / 2, w: pw, h: ph };
    return { panel: fallback, buttons: [], fits: false };
}
