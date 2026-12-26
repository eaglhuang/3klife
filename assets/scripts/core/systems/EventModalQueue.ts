// @spec-source → 事件彈窗統一佇列（feat/event-modal-1224）：全遊戲共用一條 Modal 佇列
/**
 * EventModalQueue — 全遊戲事件彈窗統一佇列（純邏輯，不依賴 cc）。
 *
 * - 一次只顯示一則；其餘排隊。
 * - 出場順序：先看種類優先序（EVENT_MODAL_KIND_ORDER），同序先進先出。
 * - 同一季的「成果類」（domestic-outcome）若還在排隊中，合併成一張（payloads 串在一起）。
 *   已在顯示中的那一張不再被合併，避免演到一半內容被改掉。
 * - 不碰存檔、不碰事件效果；宿主（Cocos 端）負責實際開窗與關窗。
 *
 * Unity 對照：單執行緒 Modal Queue，Next 前先看 IsShowing。
 */

/** 全遊戲事件彈窗種類；順序即出場優先序（季報類先於成果，成果先於領獎，需要選擇的決策事件最後） */
export type EventModalKind = 'season-popup' | 'domestic-outcome' | 'reward' | 'story-card' | 'season-event';

/** 出場優先序（數字越小越先出） */
export const EVENT_MODAL_KIND_ORDER: readonly EventModalKind[] = [
    'season-popup',
    'domestic-outcome',
    'reward',
    'story-card',
    'season-event',
];

/** 這些種類可以在同一季合併（目前只有農耕成果） */
const MERGEABLE_KINDS: ReadonlySet<EventModalKind> = new Set<EventModalKind>(['domestic-outcome']);

export interface EventModalEntry<P> {
    readonly kind: EventModalKind;
    /** 所屬季（遊戲內 totalSeasonsElapsed）；合併只在同一季內發生，無季概念的種類填 null */
    readonly season: number | null;
    /** 本則內容；合併時陣列串接 */
    readonly payloads: readonly P[];
    /** 進佇列的先後序號 */
    readonly seq: number;
}

export class EventModalQueue<P> {
    private _pending: EventModalEntry<P>[] = [];
    private _current: EventModalEntry<P> | null = null;
    private _seq = 0;

    /** 目前顯示中的彈窗（沒有則為 null） */
    get current(): EventModalEntry<P> | null {
        return this._current;
    }

    /** 佇列與顯示中都沒有彈窗 */
    isIdle(): boolean {
        return this._current === null && this._pending.length === 0;
    }

    /** 排隊中（不含顯示中）的則數 */
    pendingCount(): number {
        return this._pending.length;
    }

    /**
     * 加入一筆內容。若是可合併種類、且同季已有排隊中的同種彈窗，就併進去並回傳 'merged'；
     * 否則新開一則並回傳 'queued'。
     */
    enqueue(kind: EventModalKind, season: number | null, payload: P): 'queued' | 'merged' {
        if (MERGEABLE_KINDS.has(kind)) {
            const target = this._pending.find((entry) => entry.kind === kind && entry.season === season);
            if (target) {
                const index = this._pending.indexOf(target);
                this._pending[index] = { ...target, payloads: [...target.payloads, payload] };
                return 'merged';
            }
        }
        this._pending.push({ kind, season, payloads: [payload], seq: this._seq++ });
        return 'queued';
    }

    /**
     * 取下一則要顯示的彈窗。已有顯示中的彈窗、或佇列為空時回傳 null；
     * 否則把依優先序最前面的一則設為顯示中並回傳它。
     */
    next(): EventModalEntry<P> | null {
        if (this._current !== null) return null;
        const [head] = this.sortedPending();
        if (!head) return null;
        this._pending = this._pending.filter((entry) => entry !== head);
        this._current = head;
        return head;
    }

    /** 顯示中的彈窗已收起；之後再呼叫 next() 取下一則。沒有顯示中的彈窗時是空操作。 */
    done(): void {
        this._current = null;
    }

    private sortedPending(): EventModalEntry<P>[] {
        const rank = (kind: EventModalKind): number => EVENT_MODAL_KIND_ORDER.indexOf(kind);
        return this._pending.slice().sort((a, b) => rank(a.kind) - rank(b.kind) || a.seq - b.seq);
    }
}

/* ── 文字自動縮字（留 1.5 倍字寬給譯文變長） ─────────────────── */

/** 譯文預留倍率：譯文比 zh-TW 長時仍放得下 */
export const EVENT_MODAL_TEXT_RESERVE = 1.5;

/** 按鈕與一句話的最小字級（css px）；縮到此為止，再放不下就換行 */
export const EVENT_MODAL_MIN_FONT_PX = 16;

/** 粗估單字寬：CJK 與全形約 1 em，其餘（拉丁、數字、標點）約 0.55 em */
export function estimateGlyphWidthEm(ch: string): number {
    const code = ch.codePointAt(0) ?? 0;
    const wide = (code >= 0x2e80 && code <= 0x9fff) || (code >= 0xac00 && code <= 0xd7af) || (code >= 0xff00 && code <= 0xffef);
    return wide ? 1 : 0.55;
}

/** 粗估整句寬（px）：逐字加總 em 再乘字級 */
export function estimateTextWidthPx(text: string, fontPx: number): number {
    let em = 0;
    for (const ch of text) em += estimateGlyphWidthEm(ch);
    return em * fontPx;
}

export interface TextFitResult {
    /** 套用後字級（css px）；不低於 EVENT_MODAL_MIN_FONT_PX */
    readonly fontPx: number;
    /** 即使縮到最小仍放不下，宿主應允許換行（最多兩行） */
    readonly wrap: boolean;
}

/**
 * 依框寬決定字級：先以 1.5 倍字寬估算，超出就等比縮小，但不小於 16 css px。
 * 縮到 16 仍超出時回傳 wrap=true，由宿主換行。
 */
export function fitTextToBox(text: string, boxWidthPx: number, desiredFontPx: number): TextFitResult {
    const reserved = (fontPx: number): number => estimateTextWidthPx(text, fontPx) * EVENT_MODAL_TEXT_RESERVE;
    if (boxWidthPx <= 0) return { fontPx: EVENT_MODAL_MIN_FONT_PX, wrap: true };
    if (reserved(desiredFontPx) <= boxWidthPx) return { fontPx: desiredFontPx, wrap: false };
    // 等比縮字：寬度與字級成正比，可直接算出上限
    const unitWidth = estimateTextWidthPx(text, 1) * EVENT_MODAL_TEXT_RESERVE;
    const fitted = unitWidth > 0 ? Math.floor(boxWidthPx / unitWidth) : desiredFontPx;
    if (fitted >= EVENT_MODAL_MIN_FONT_PX) return { fontPx: Math.min(fitted, desiredFontPx), wrap: false };
    return { fontPx: EVENT_MODAL_MIN_FONT_PX, wrap: true };
}
