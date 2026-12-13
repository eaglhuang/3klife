// @spec-source → 主戰場UI規格書.md §4.1 Toast 提示（doc_ui_0001，PROG-2-1894）
/**
 * ToastMotion — Toast 停留與上浮消失的參數（純邏輯，不依賴 cc）
 *
 * 規格 §4.1：出現 2 秒後自動上浮消失。
 * 呼叫端沒指定時長時用 TOAST_DEFAULT_HOLD_SEC；停留不少於 TOAST_MIN_HOLD_SEC，避免一閃即逝。
 * 消失時同時淡出並向上移 TOAST_RISE_PX。
 *
 * Unity 對照：像 DOTween 序列的參數表（Delay → Join(DOFade, DOLocalMoveY)）。
 */

export const TOAST_DEFAULT_HOLD_SEC = 2;
export const TOAST_MIN_HOLD_SEC = 0.2;
export const TOAST_FADE_SEC = 0.3;
export const TOAST_RISE_PX = 40;

/** 停留秒數：未指定或無效時用預設 2 秒，且不少於下限 */
export function toastHoldSec(duration?: number): number {
    if (duration === undefined || !Number.isFinite(duration)) return TOAST_DEFAULT_HOLD_SEC;
    return Math.max(TOAST_MIN_HOLD_SEC, duration);
}

// ─── 括號詞不斷行（PROG-2-10127）：「【才思出眾】」這類詞不可被換行拆成兩半 ───

const BRACKET_PAIRS: Readonly<Record<string, string>> = { '【': '】', '「': '」', '『': '』', '（': '）', '《': '》' };

/** 近似字寬：半形字元算半格，其餘算一格（Label 的 CJK 字寬 = 字級） */
function glyphUnits(ch: string): number {
    return ch.charCodeAt(0) < 0x80 ? 0.5 : 1;
}

/**
 * 在「會被換行拆開」的括號詞前面補換行，讓整個括號詞落在下一行行首。
 * 逐字模擬 Label 的貪婪換行；其餘字元不動（照舊由 Label 自己換行）。
 * 括號詞本身比一行還長時不處理（再怎麼換都會斷）。
 */
export function keepBracketsTogether(text: string, unitsPerLine: number): string {
    if (!Number.isFinite(unitsPerLine) || unitsPerLine <= 0 || text.length === 0) return text;
    const chars = Array.from(text);
    let out = '';
    let col = 0;
    for (let i = 0; i < chars.length;) {
        const ch = chars[i];
        if (ch === '\n') { out += ch; col = 0; i += 1; continue; }
        const close = BRACKET_PAIRS[ch];
        const end = close === undefined ? -1 : chars.indexOf(close, i + 1);
        const group = end > i ? chars.slice(i, end + 1) : [ch];
        const width = group.reduce((sum, g) => sum + glyphUnits(g), 0);
        if (group.length > 1 && !group.includes('\n') && width <= unitsPerLine) {
            if (col > 0 && col + width > unitsPerLine) { out += '\n'; col = 0; }
            out += group.join('');
            col = (col + width) % unitsPerLine;
            i += group.length;
            continue;
        }
        col += glyphUnits(ch);
        if (col > unitsPerLine) col = glyphUnits(ch);
        out += ch;
        i += 1;
    }
    return out;
}

/**
 * 一行保守可放幾個全形字：Label 寬度 ÷（字級＋字距）再少算 1 格。
 * Label 實際換行比理論值早（字距、標點、粗體），剛好塞滿的括號詞會被拆開（PROG-2-10141）；
 * 少算只會讓括號詞提早換行，不會被拆。
 */
export function toastUnitsPerLine(width: number, fontSize: number, spacingX: number): number {
    if (!Number.isFinite(width) || width <= 0) return 0;
    return Math.max(1, Math.floor(width / Math.max(1, fontSize + spacingX)) - 1);
}

// ─── 戰場提示真實時間（PROG-2-11308）：淡入、停留、淡出一律吃真實時鐘，不吃戰場 x2／暫停的 dt ───

export const TOAST_FX_IN_MS = 150;
export const TOAST_FX_OUT_MS = 300;

export type ToastFxPhase = 'in' | 'hold' | 'out';

/** 真實時間的提示動畫狀態；startMs 為本段開始的毫秒（Date.now）。 */
export interface ToastFx {
    phase: ToastFxPhase;
    startMs: number;
    holdMs: number;
    outMs: number;
    /** 進入淡出時的起始透明度（0～255）；從停留直接進淡出時為 255 */
    fromAlpha: number;
}

/**
 * 推進到 nowMs：回傳這一幀的透明度（0～255）與新狀態；淡出段走完回傳 done=true。
 * 段與段以「上一段的理論結束時刻」接續，不因幀率或卡頓累積誤差；nowMs 跳很遠也會一次跨過數段。
 */
export function stepToastFx(fx: ToastFx, nowMs: number): { fx: ToastFx; alpha: number; done: boolean } {
    let cur = fx;
    if (cur.phase === 'in') {
        const k = Math.min(1, Math.max(0, (nowMs - cur.startMs) / TOAST_FX_IN_MS));
        if (k < 1) return { fx: cur, alpha: 255 * k, done: false };
        cur = { ...cur, phase: 'hold', startMs: cur.startMs + TOAST_FX_IN_MS };
    }
    if (cur.phase === 'hold') {
        if (nowMs - cur.startMs < cur.holdMs) return { fx: cur, alpha: 255, done: false };
        cur = { ...cur, phase: 'out', startMs: cur.startMs + cur.holdMs, fromAlpha: 255 };
    }
    const k = cur.outMs <= 0 ? 1 : Math.min(1, Math.max(0, (nowMs - cur.startMs) / cur.outMs));
    return { fx: cur, alpha: cur.fromAlpha * (1 - k), done: k >= 1 };
}
