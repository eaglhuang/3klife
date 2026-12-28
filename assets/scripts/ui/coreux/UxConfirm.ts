// @spec-source → 太守府、外交、征伐新畫面（PROG-2-12409）
/**
 * UxConfirm — 花大錢或不能反悔的事先問一次：後面整頁壓暗，中間一張小視窗。純 TS。
 * 後面的按鈕還在畫面上，宿主頁在確認時只能收 'no' 與 'yes'。
 *
 * Unity 對照：共用的 Modal 版型。
 */
import { uxTextWidth, type UxFrame, type UxItem, type UxRect } from './UxDraw';

export interface UxConfirmView { title: string; lines: readonly string[]; no: string; yes: string; /** 第三顆鈕（動作 'alt'），排在 yes 右邊；沒給就照舊兩顆 */ alt?: string }

/**
 * extra 是標題下方要留給頭像的高度；回傳那塊位置。
 * avoid 是後面那顆開窗用的鈕：小視窗往上移，讓兩顆確認鈕不疊在它上面（同一處按兩下不會直接確定）；
 * 上面不夠高就縮 extra 那塊。
 */
export function uxConfirm(f: UxFrame, out: UxItem[], view: UxConfirmView, extra = 0, avoid?: UxRect): UxRect {
    const p = f.portrait;
    const { safe } = f;
    const pad = p ? 16 : 48;
    const gap = p ? 10 : 20;
    const titleSize = p ? 20 : 44;
    const titleH = p ? 32 : 68;
    const lineSize = p ? 15 : 34;
    const lineH = p ? 24 : 54;
    const buttonH = p ? 58 : 116;
    const w = p ? safe.w - 28 : 880;
    const fixed = pad * 2 + titleH + view.lines.length * lineH + gap * 2 + buttonH;
    // 視窗下緣最低能到哪：確認鈕下緣要停在 avoid 上緣之上
    const floor = avoid ? avoid.y - gap + pad : Infinity;
    extra = Math.max(0, Math.min(extra, floor - safe.y - fixed));
    const h = fixed + extra;
    const box = { x: safe.x + (safe.w - w) / 2, y: Math.min(safe.y + (safe.h - h) / 2, floor - h), w, h };
    const x = box.x + pad;
    const inner = w - pad * 2;
    const extraRect = { x, y: box.y + pad + titleH + gap / 2, w: inner, h: extra };
    const linesY = extraRect.y + extra;
    const buttonY = box.y + h - pad - buttonH;
    const noW = Math.max(inner * (view.alt === undefined ? 0.36 : 0.2), uxTextWidth(view.no, lineSize) + pad);
    const restW = inner - noW - gap;
    const yesW = view.alt === undefined ? restW : (restW - gap) / 2;
    out.push(
        { k: 'box', style: 'panel', x: -40, y: -40, w: f.w + 80, h: f.h + 80 },
        { k: 'box', style: 'row', ...box },
        { k: 'text', text: view.title, size: titleSize, color: 'hi', bold: true, align: 'center', x, y: box.y + pad, w: inner, h: titleH },
        ...view.lines.map((text, i): UxItem => ({ k: 'text', text, size: lineSize, color: 'cream', align: 'center', x, y: linesY + i * lineH, w: inner, h: lineH })),
        { k: 'button', name: 'BtnConfirmNo', action: 'no', style: 'dark', label: view.no, size: p ? 17 : 36, x, y: buttonY, w: noW, h: buttonH },
        { k: 'button', name: 'BtnConfirmYes', action: 'yes', style: 'gold', label: view.yes, size: p ? 19 : 42, x: x + noW + gap, y: buttonY, w: yesW, h: buttonH },
        ...(view.alt === undefined ? [] : [{ k: 'button', name: 'BtnConfirmAlt', action: 'alt', style: 'gold', label: view.alt, size: p ? 19 : 42, x: x + noW + gap * 2 + yesW, y: buttonY, w: yesW, h: buttonH } as UxItem]),
    );
    return extraRect;
}

/** 標題列右側的庫存：橫屏排一列、直屏疊兩行 */
export function uxStock(f: UxFrame, out: UxItem[], items: readonly { label: string; value: string }[]): void {
    const p = f.portrait;
    const size = p ? 13 : 32;
    const right = f.safe.x + f.safe.w - (p ? 10 : 28);
    const h = p ? 20 : 52;
    let x = right;
    [...items].reverse().forEach((item, back) => {
        const valueW = Math.ceil(uxTextWidth(item.value, size) + (p ? 4 : 10));
        const labelW = Math.ceil(uxTextWidth(item.label, size) + (p ? 4 : 10));
        const row = items.length - 1 - back;
        const y = p ? f.safe.y + 29 - (items.length * h) / 2 + row * h : f.safe.y + 35;
        const end = p ? right : x;
        out.push(
            { k: 'text', text: item.label, size, color: 'dim', align: 'right', x: end - valueW - labelW, y, w: labelW, h },
            { k: 'text', text: item.value, size, color: 'hi', bold: true, align: 'right', x: end - valueW, y, w: valueW, h },
        );
        x = end - valueW - labelW - 32;
    });
}

/** 庫存佔掉的寬度，標題要讓開 */
export function uxStockWidth(f: UxFrame, items: readonly { label: string; value: string }[]): number {
    const size = f.portrait ? 13 : 32;
    const widths = items.map((item) => uxTextWidth(item.label + item.value, size) + (f.portrait ? 10 : 54));
    return Math.ceil(f.portrait ? Math.max(...widths) : widths.reduce((sum, w) => sum + w, 0));
}
