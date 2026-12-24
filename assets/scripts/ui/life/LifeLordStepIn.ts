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
import { layoutFindButton, unitOf } from './LifeFindButtonLayout';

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

/** 主公插手版面：三顆按鈕、標題、左右兩位頭像與名字；放在畫面下半（底部按鈕列之上） */
export interface LordChoiceLayout {
    panel: Rect;
    /** 順序同 LORD_CHOICES：stop、watch、fan */
    buttons: Rect[];
    title: Rect;
    avatars: Rect[];
    names: Rect[];
    /** 按鈕與標題字級：按鈕高的三成 */
    font: number;
    fits: boolean;
}

const BTN_W = 108;
const BTN_H = 84;
const BTN_GAP = 8;
const TITLE_H = 32;
const AV = 56;
const NAME_H = 20;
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
    const rowW = 3 * BTN_W + 2 * BTN_GAP;
    const sideW = rowW + 2 * (AV + BTN_GAP) + 2 * PAD;
    // 夠寬：頭像放按鈕左右；否則頭像放在按鈕上方兩側
    const sides = w / u0 >= sideW + 2 * MARGIN;
    const natW = sides ? sideW : rowW + 2 * PAD;
    const headH = sides ? TITLE_H : AV + NAME_H;
    const k = Math.min(1, (w - 2 * MARGIN * u0) / (natW * u0));
    const u = u0 * k;
    const pw = natW * u;
    const ph = (headH + BTN_H + 2 * PAD) * u;
    const left = -pw / 2;
    const top = h / 2 - MARGIN * u0;
    // 先從底部按鈕列之上往上找；放不下（矮畫面）再從最底找
    const find = layoutFindButton(w, h);
    const starts = [find.y + find.h + PAD * u, -h / 2 + MARGIN * u0];
    for (let s = 0; s < starts.length; s++) {
        for (let y = starts[s]; y + ph <= top; y += STEP * u) {
            const panel: Rect = { x: left, y, w: pw, h: ph };
            if (!insideCanvas(panel, w, h) || avoid.some((r) => overlaps(panel, r))) continue;
            const bx = left + PAD * u + (sides ? (AV + BTN_GAP) * u : 0);
            const by = y + PAD * u;
            const buttons = [0, 1, 2].map((i): Rect => ({ x: bx + i * (BTN_W + BTN_GAP) * u, y: by, w: BTN_W * u, h: BTN_H * u }));
            const avX = [left + PAD * u, left + pw - (PAD + AV) * u];
            const nameY = sides ? by + (BTN_H - AV - NAME_H) / 2 * u : by + BTN_H * u;
            const names = avX.map((x): Rect => ({ x, y: nameY, w: AV * u, h: NAME_H * u }));
            const avatars = avX.map((x): Rect => ({ x, y: nameY + NAME_H * u, w: AV * u, h: AV * u }));
            const title: Rect = sides
                ? { x: bx, y: by + BTN_H * u, w: rowW * u, h: TITLE_H * u }
                // 直拿：兩個頭像中間整塊給標題（可換兩行）
                : { x: left + (PAD + AV) * u, y: by + BTN_H * u, w: pw - 2 * (PAD + AV) * u, h: (NAME_H + AV) * u };
            return { panel, buttons, title, avatars, names, font: BTN_H * 0.3 * u, fits: true };
        }
    }
    const none: Rect = { x: left, y: -h / 2, w: pw, h: ph };
    return { panel: none, buttons: [], title: none, avatars: [], names: [], font: 0, fits: false };
}
