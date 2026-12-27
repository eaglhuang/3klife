// @spec-source → 1227-a 載入頁整頁重做（mailbox/to-cloud/20261226-2155 第二節）
/**
 * LoadingHeroModel — 載入頁的內容與版面算式（純 TS，不依賴 cc）。
 * 只有四樣：名字與稱號、一句台詞、一條遊戲小提示、進度條加百分比。挑哪一位由呼叫端決定。
 * 尺寸單位 css px。
 */

import { isLineBlockedFor } from '../../core/systems/AdultGate';

export const LOADING_HERO = { name: 28, text: 18, line: 26, pad: 14, gap: 8, bar: 10 } as const;

/** 還沒定案、先藏起來的詞：小提示與生平含有任何一個就不用 */
const HIDDEN_WORDS = /命鏡|命紋|命格|命相|英靈|未持有|稀有度|階段/;

export interface LoadingHeroText {
    readonly name: string;
    readonly title: string;
    /** 含引號的台詞，或一小段生平；沒有就空字串 */
    readonly quote: string;
}

export function loadingHeroText(
    general: { id: string; name?: string; title?: string; historicalQuip?: string }, lines: Readonly<Record<string, string>>,
): LoadingHeroText {
    const line = isLineBlockedFor(general.id, lines[general.id]) ? '' : lines[general.id];
    const bio = isLineBlockedFor(general.id, general.historicalQuip) ? '' : general.historicalQuip?.trim() ?? '';
    return {
        name: general.name ?? general.id,
        title: (general.title ?? '').replace(/[【】]/g, '').trim(),
        quote: line ? `「${line}」` : HIDDEN_WORDS.test(bio) ? '' : bio,
    };
}

/** 台詞、稱號、小提示只有繁中；其他語系整塊不顯示，不混中文 */
export function loadingHasText(locale: string): boolean {
    return locale === 'zh-TW';
}

/** 哪幾塊有字；沒有的塊不佔高度 */
export interface LoadingHeroParts { readonly title: boolean; readonly quote: boolean; readonly hint: boolean }

/** 一次載入只挑一條；系統與歷史兩池，含藏起來的詞就跳過 */
export function pickLoadingHint(
    content: { categories?: Partial<Record<string, readonly string[]>> } | null | undefined, random: () => number = Math.random,
): string {
    const pool = [...(content?.categories?.system ?? []), ...(content?.categories?.history ?? [])].filter((t) => !HIDDEN_WORDS.test(t));
    return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] ?? '';
}

export interface LoadingBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface LoadingHeroLayout {
    /** 立繪框：和字的面板不重疊 */
    readonly hero: LoadingBox;
    readonly panel: LoadingBox;
    readonly name: LoadingBox;
    readonly title: LoadingBox;
    readonly quote: LoadingBox;
    readonly hint: LoadingBox;
    readonly bar: LoadingBox;
    readonly percent: LoadingBox;
    readonly textLines: number;
}

/** width、height＝安全區內可用大小；回傳以它的中心為原點、y 向上 */
export function loadingHeroLayout(
    width: number, height: number, parts: LoadingHeroParts = { title: true, quote: true, hint: true },
): LoadingHeroLayout {
    const { line, pad, gap, bar } = LOADING_HERO;
    const portrait = height >= width;
    // 台詞與提示各最多三行；矮畫面退成兩行
    const textLines = height >= 340 ? 3 : 2;
    const nameH = 36;
    const titleH = parts.title ? line : 0;
    const quoteH = parts.quote ? textLines * line : 0;
    const hintH = parts.hint ? textLines * line : 0;
    const after = (size: number): number => (size ? size + gap : 0);
    const panelH = pad * 2 + nameH + titleH + gap + after(quoteH) + after(hintH) + bar + 4 + line;
    const panelW = portrait ? width - gap * 2 : Math.round(width * 0.56);
    const h = portrait ? panelH : Math.min(panelH, height);
    const panel = {
        x: portrait ? 0 : width / 2 - panelW / 2,
        y: portrait ? -height / 2 + h / 2 : 0,
        w: panelW, h,
    };
    const hero = portrait
        ? { x: 0, y: (h + gap) / 2, w: width, h: Math.max(0, height - h - gap) }
        : { x: -width / 2 + (width - panelW - gap) / 2, y: 0, w: width - panelW - gap, h: height };
    let top = panel.y + panel.h / 2 - pad;
    const w = panel.w - pad * 2;
    const take = (size: number, after: number = 0): LoadingBox => {
        const box = { x: panel.x, y: top - size / 2, w, h: size };
        top -= size + after;
        return box;
    };
    const name = take(nameH);
    const title = take(titleH, gap);
    const quote = take(quoteH, quoteH ? gap : 0);
    const hint = take(hintH, hintH ? gap : 0);
    const barBox = take(bar, 4);
    const percent = take(line);
    return { hero, panel, name, title, quote, hint, bar: barBox, percent, textLines };
}

/** 放不下的尾端換成「…」，字級不縮 */
export function loadingClamp(text: string, width: number, lines: number, textWidth: (t: string, font: number) => number): string {
    const room = width * lines * 0.94;
    if (textWidth(text, LOADING_HERO.text) <= room) return text;
    const chars = Array.from(text);
    while (chars.length && textWidth(`${chars.join('')}…`, LOADING_HERO.text) > room) chars.pop();
    return `${chars.join('')}…`;
}
