/**
 * MailboxSkin — 季報信箱整頁的白瓷外觀（純函式）。版面與點擊不變，只換底色、外框、字色與材質。
 * 帶箭頭圖示的鈕不套材質圖：箭頭畫在鈕自己的底上，材質圖會蓋住它。
 */
import { BUTTON, MAIN_GLAZE, SKIN } from './AcademyMobileSkin';
import type { UxBox, UxButton, UxItem, UxPaintSpec, UxTextColor } from './UxDraw';

const EDGE = '#d9b45a';
const paint = (fill: string, radius: number, edge: string = EDGE, line = 3): UxPaintSpec => ({ fill, edge, line, radius });
const ink = (fill: string, edge?: string, line?: number): NonNullable<UxButton['paint']> => ({ ...paint(fill, 24, edge, line), text: SKIN.ink, sub: SKIN.ink });

export const MAIL_SKIN = {
    /** 蓋在場景上的白霧 */
    veil: paint('#eef6f9e0', 0, '#eef6f900', 0),
    header: paint(SKIN.panel, 0),
    paper: paint('#ffffff', 24),
    button: ink('#ffffff'),
    row: ink(SKIN.panel),
    rowOn: ink(SKIN.goldPale, '#b8862c', 6),
    rowDone: ink('#e3edf1', '#b9cdd6'),
} as const;

/** 原本深底用的字色換成白底看得清楚的字色 */
const TINT: Partial<Record<UxTextColor, string>> = { cream: SKIN.ink, dim: '#4d6b78', hi: SKIN.goldDeep };

function button(item: UxButton): UxButton {
    const off = { offPaint: BUTTON.off };
    if (item.style === 'gold') return { ...item, ...off, paint: MAIN_GLAZE, material: 'main' };
    if (item.style === 'rowOn' || item.style === 'rowDone') return { ...item, ...off, paint: MAIL_SKIN[item.style] };
    if (item.style === 'row') return { ...item, ...off, paint: MAIL_SKIN.row, material: 'sub' };
    return { ...item, ...off, paint: MAIL_SKIN.button, ...(item.icon ? {} : { material: 'capsule' as const }) };
}

export function porcelainMail(items: readonly UxItem[]): UxItem[] {
    const out: UxItem[] = [];
    let veiled = false;
    let onTag = false;
    for (const item of items) {
        const tagText: boolean = onTag;
        onTag = item.k === 'box' && item.style === 'tag';
        if (item.k === 'button') { out.push(button(item)); continue; }
        if (item.k === 'text') {
            const tint = tagText ? undefined : TINT[item.color];
            out.push(tint ? { ...item, tint } : item);
            continue;
        }
        if (item.k === 'box' && item.style === 'header') { out.push({ ...item, paint: MAIL_SKIN.header }); continue; }
        if (item.k === 'box' && item.style === 'paper') { out.push({ ...item, paint: MAIL_SKIN.paper, material: 'panel' }); continue; }
        // 第一張鋪滿的圖是整頁底圖：提亮後蓋一層白霧
        if (item.k === 'image' && !item.framed && !veiled) {
            veiled = true;
            const veil: UxBox = { k: 'box', style: 'panel', paint: MAIL_SKIN.veil, x: item.x, y: item.y, w: item.w, h: item.h };
            out.push({ ...item, bright: 1 }, veil);
            continue;
        }
        out.push(item);
    }
    return out;
}
