// @spec-source → docs/ui-ux/ui-kit-interface.md (doc_other_4292) v0.2
/** UiKitLogic — 共用元件的尺寸、按下判定、彈窗排隊（純函式與純類別，不依賴 cc）。 */
import type { MaterialKind } from '../core/MaterialPlateLogic';
import type { UiButtonEvent, UiButtonRole, UiButtonView, UiPopupSize, UiPopupView } from './UiKitTypes';

/** 單位：css px */
export const UI_KIT = {
    touch: 44, bodyFont: 16, buttonFont: 14, tagFont: 12,
    /** 彈窗角花往內 19，內容避讓 20 */
    corner: 20, gap: 8,
    safePortrait: { left: 0, right: 0, top: 47, bottom: 34 },
    safeLandscape: { left: 47, right: 47, top: 0, bottom: 21 },
    /** 短邊低於這個值才算手機，套安全區下限 */
    phoneShortSide: 500,
} as const;

export interface UiInsets { left: number; right: number; top: number; bottom: number }
export interface UiSize { width: number; height: number }

/** 裝置回報（設計單位）與標準下限取較大者；只有手機套下限 */
export function uiSafeInsets(host: UiSize, reported: UiInsets, cssScale: number): UiInsets {
    const css = Math.max(0.01, cssScale);
    if (Math.min(host.width, host.height) * css >= UI_KIT.phoneShortSide) return reported;
    const min = host.height > host.width ? UI_KIT.safePortrait : UI_KIT.safeLandscape;
    return {
        left: Math.max(reported.left, min.left / css), right: Math.max(reported.right, min.right / css),
        top: Math.max(reported.top, min.top / css), bottom: Math.max(reported.bottom, min.bottom / css),
    };
}

/** 「畫面.鈕名」，小寫開頭的英數，可多層 */
export const isUiButtonId = (id: string): boolean => /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9]*)+$/.test(id);

/** 按下去要發什麼；null＝等待中，不理會 */
export function uiButtonTap(view: UiButtonView, longPress = false): UiButtonEvent | null {
    const { id, state } = view;
    if (state?.kind === 'busy') return null;
    if (state?.kind === 'locked' || state?.kind === 'disabled') return { type: 'blocked', id, why: state.kind, reason: state.reason };
    if (view.price && !view.price.affordable) return { type: 'blocked', id, why: 'unaffordable' };
    return { type: longPress && view.longPress ? 'longPress' : 'press', id };
}

/** 畫成停用外觀；買不起仍照常畫，只有價格變色 */
export const uiButtonLooksOff = (view: UiButtonView): boolean => (view.state?.kind ?? 'normal') !== 'normal';

const ROLE_KIND: Readonly<Record<UiButtonRole, MaterialKind>> = { primary: 'main', secondary: 'sub', tertiary: 'plate' };
export const uiButtonMaterial = (role: UiButtonRole): MaterialKind => ROLE_KIND[role];

export const uiBadgeText = (value: number): string => (value > 99 ? '99+' : String(Math.max(0, Math.floor(value))));

export interface UiBox { x: number; y: number; w: number; h: number }
export interface UiPopupLayout {
    panel: UiBox;
    title: UiBox;
    content: UiBox;
    buttons: UiBox[];
    corner: UiBox | null;
    help: UiBox | null;
    back: UiBox | null;
}

const POPUP_CSS: Readonly<Record<Exclude<UiPopupSize, 'full'>, UiSize>> = {
    small: { width: 320, height: 240 }, medium: { width: 343, height: 480 },
};
/** 內容區至少留這麼高，按鈕上下排時面板跟著長高 */
const MIN_CONTENT_CSS = 72;
const MIN_ROW_BUTTON_CSS = 104;

/**
 * 以螢幕中心為原點、y 向上，單位是設計單位。
 * contentCss＝內容想要的高度（css px），面板會長高到放得下或碰到安全區為止。
 * 按鈕放得下就並排，放不下上下排（最後一顆在最下面，拇指最近）。
 */
export function uiPopupLayout(host: UiSize, insets: UiInsets, cssScale: number, view: UiPopupView, contentCss = 0): UiPopupLayout {
    const css = Math.max(0.01, cssScale);
    const px = (value: number): number => value / css;
    const freeW = host.width - insets.left - insets.right;
    const freeH = host.height - insets.top - insets.bottom;
    const cx = (insets.left - insets.right) / 2;
    const cy = (insets.bottom - insets.top) / 2;
    const margin = px(16);
    const pad = px(UI_KIT.corner + 4);
    const touch = px(UI_KIT.touch);
    const gap = px(UI_KIT.gap);
    const count = view.buttons?.length ?? 0;
    // 橫拿高度很少：寬度夠就加寬面板讓按鈕排成一列
    const rowW = pad * 2 + count * px(Math.max(MIN_ROW_BUTTON_CSS, view.minButtonCss ?? 0)) + Math.max(0, count - 1) * gap;
    const w = view.size === 'full' ? freeW : Math.min(freeW - margin * 2, Math.max(px(POPUP_CSS[view.size].width), rowW));
    const inner = w - pad * 2;
    const inRow = count <= 1 || w >= rowW - 0.01;
    const rows = inRow ? Math.min(1, count) : count;
    const buttonsH = rows * (touch + gap);
    const hasBack = view.back ?? view.size === 'full';
    // 返回鍵自己佔一列，不和按鈕搶位置
    const backH = hasBack ? touch + gap : 0;
    const chrome = pad * 2 + touch + gap + buttonsH + backH;
    const h = view.size === 'full' ? freeH
        : Math.min(freeH - margin * 2, Math.max(px(POPUP_CSS[view.size].height), chrome + px(Math.max(MIN_CONTENT_CSS, contentCss))));

    const top = cy + h / 2 - pad;
    const bottom = cy - h / 2 + pad;
    const left = cx - inner / 2;
    const buttons: UiBox[] = [];
    const each = inRow && count ? (inner - gap * (count - 1)) / count : inner;
    for (let i = 0; i < count; i++) {
        buttons.push(inRow
            ? { x: left + each / 2 + i * (each + gap), y: bottom + backH + touch / 2, w: each, h: touch }
            : { x: cx, y: bottom + backH + touch / 2 + (count - 1 - i) * (touch + gap), w: each, h: touch });
    }
    const contentTop = top - touch - gap;
    const contentBottom = bottom + backH + buttonsH;
    const side = view.close.corner || view.help ? touch + gap : 0;
    return {
        panel: { x: cx, y: cy, w, h },
        title: { x: cx, y: top - touch / 2, w: inner - side * 2, h: touch },
        content: { x: cx, y: (contentTop + contentBottom) / 2, w: inner, h: Math.max(0, contentTop - contentBottom) },
        buttons,
        corner: view.close.corner ? { x: left + inner - touch / 2, y: top - touch / 2, w: touch, h: touch } : null,
        help: view.help ? { x: left + touch / 2, y: top - touch / 2, w: touch, h: touch } : null,
        back: hasBack ? { x: left + px(48), y: bottom + touch / 2, w: px(96), h: touch } : null,
    };
}

export type UiOverlayKind = 'confirm' | 'popup' | 'reward';
interface OverlayTicket { kind: UiOverlayKind; open: () => void }

/** 彈窗排隊：同時只有一層確認框；確認框開著時新彈窗等它；領獎等所有彈窗關掉、排最後 */
export class UiOverlayGate {
    private readonly _open = new Set<OverlayTicket>();
    private readonly _waiting = new Set<OverlayTicket>();

    /** 輪到時呼叫 open（可能立刻）。回傳釋放函式，可重複呼叫；還在排隊時呼叫＝取消 */
    request(kind: UiOverlayKind, open: () => void): () => void {
        const ticket: OverlayTicket = { kind, open };
        this._waiting.add(ticket);
        this._drain();
        return () => {
            const waited = this._waiting.delete(ticket);
            const opened = this._open.delete(ticket);
            if (waited || opened) this._drain();
        };
    }

    isOpen(kind: UiOverlayKind): boolean {
        return Array.from(this._open).some((ticket) => ticket.kind === kind);
    }

    private _canOpen(kind: UiOverlayKind): boolean {
        if (kind === 'reward') return this._open.size === 0;
        return !this.isOpen('confirm') && !this.isOpen('reward');
    }

    private _drain(): void {
        for (const kind of ['confirm', 'popup', 'reward'] as const) {
            for (const ticket of Array.from(this._waiting)) {
                // open 可能又觸發排隊，所以每次重新確認還在等
                if (ticket.kind !== kind || !this._waiting.has(ticket) || !this._canOpen(kind)) continue;
                this._waiting.delete(ticket);
                this._open.add(ticket);
                ticket.open();
            }
        }
    }
}
