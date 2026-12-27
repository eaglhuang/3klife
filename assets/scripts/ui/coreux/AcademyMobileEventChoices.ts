// @spec-source → 學府手機版「生活模擬風」（使用者定案 2026-12-24）；事件抉擇長選項換行完整顯示
/**
 * AcademyMobileEventChoices — 直式事件面板的選項大鈕（純 TS，不依賴 cc）。
 *
 * 選項上下排、全寬；文字一律換行、不截斷，按鈕跟著長高。
 * 「標題（效果）」格式的選項拆成兩段：上面標題、下面效果。
 *
 * Unity 對照：VerticalLayoutGroup ＋ 每顆按鈕的 ContentSizeFitter。
 */
import { uxLineCount, UX_LINE, type UxItem, type UxRect } from './UxDraw';
import type { SessionPanelButton } from './AcademySessionPageModel';
import { BUTTON, SKIN, flat } from './AcademyMobileSkin';

/** 單位同 AcademyMobileLayout：360x640 換算約 0.89 螢幕像素／單位，68 ≈ 60 螢幕像素 */
const MIN_H = 68;
const TITLE_SIZE = 18;
const NOTE_SIZE = 16;
const PAD_X = 16;
const PAD_Y = 10;
const GAP = 8;

export interface EventChoiceBlock {
    title: string;
    note: string;
    effect: string;
    titleW: number;
    titleH: number;
    noteH: number;
    height: number;
}

/** 「A 答以兵爭大勢（智力 +15）」→ 標題與效果；沒有括號就整句當標題 */
export function splitChoiceLabel(label: string): { title: string; note: string } {
    const m = /^(.+?)\s*[（(]([^（()）]+)[）)]$/.exec(label.trim());
    return m ? { title: m[1], note: m[2] } : { title: label, note: '' };
}

const textHeight = (text: string, size: number, width: number): number => (text ? Math.ceil(uxLineCount(text, size, width) * size * UX_LINE) : 0);

/** 依按鈕寬度量出每顆的高度；有 effect 欄位時維持左標題、右效果兩欄；stacked（橫拿矮畫面）改成效果併成一段放標題下 */
export function eventChoiceBlocks(buttons: readonly SessionPanelButton[], width: number, stacked = false): EventChoiceBlock[] {
    return buttons.map((b) => {
        const under = stacked && !!b.effect;
        const effect = under ? '' : b.effect ?? '';
        const { title, note } = under ? { title: b.label, note: b.effect!.split('\n').join('、') } : effect ? { title: b.label, note: '' } : splitChoiceLabel(b.label);
        const titleW = effect ? Math.round(width * 0.6) : width - PAD_X * 2;
        const titleH = textHeight(title, TITLE_SIZE, titleW);
        const noteH = textHeight(note, NOTE_SIZE, width - PAD_X * 2);
        const effectH = textHeight(effect, NOTE_SIZE, width - PAD_X * 2 - titleW);
        return { title, note, effect, titleW, titleH, noteH, height: Math.max(MIN_H, Math.max(titleH + noteH, effectH) + PAD_Y * 2) };
    });
}

export function eventChoicesHeight(blocks: readonly EventChoiceBlock[]): number {
    return blocks.reduce((sum, b) => sum + b.height, 0) + Math.max(0, blocks.length - 1) * GAP;
}

/** 從 y 往下畫出全部選項；回傳每顆按鈕的範圍 */
export function drawEventChoices(out: UxItem[], buttons: readonly SessionPanelButton[], blocks: readonly EventChoiceBlock[], x: number, y: number, width: number, names?: readonly string[]): UxRect[] {
    const text = (value: string, size: number, tint: string, align: 'left' | 'center' | 'right', r: UxRect): void => {
        out.push({ k: 'text', text: value, size, color: 'ink', tint, bold: true, wrap: true, valign: 'middle', align, ...r });
    };
    let by = y;
    return buttons.map((b, i) => {
        const block = blocks[i];
        const h = block.height;
        const rect: UxRect = { x, y: by, w: width, h };
        out.push({ k: 'box', style: 'paper', paint: flat(SKIN.shadow, 36), x: x + 1, y: by + 4, w: width - 2, h });
        const paint = { ...BUTTON.white, radius: 36 };
        out.push({ k: 'button', name: names?.[i] ?? `MobilePanel${i}`, action: b.action, style: i === 0 ? 'gold' : 'row', paint: i === 0 ? { ...paint, fill: SKIN.mint, edge: SKIN.teal } : paint, offPaint: BUTTON.off, label: '', size: TITLE_SIZE, disabled: !b.enabled, ...rect });
        const top = by + (h - block.titleH - block.noteH) / 2;
        text(block.title, TITLE_SIZE, SKIN.ink, block.effect ? 'left' : 'center', { x: x + PAD_X, y: top, w: block.titleW, h: block.titleH });
        if (block.note) text(block.note, NOTE_SIZE, SKIN.tealDeep, 'center', { x: x + PAD_X, y: top + block.titleH, w: width - PAD_X * 2, h: block.noteH });
        if (block.effect) text(block.effect, NOTE_SIZE, SKIN.tealDeep, 'right', { x: x + PAD_X + block.titleW, y: by + 4, w: width - PAD_X * 2 - block.titleW, h: h - 8 });
        by += h + GAP;
        return rect;
    });
}
