// @spec-source → 生活圈聊天頁與送禮小窗草圖-1226（白瓷扁平＋細金邊）
/**
 * StreetTalkLayout — 大街聊天頁與送禮小窗的版面（純 TS）。字串由呼叫端備好（已翻譯）。
 * 按鈕的白瓷／藍釉外觀由 talkPlateOf 指定，呼叫端用 MaterialPlate 套上；對話框是不透明淺底（MaterialPlate 白瓷面板）。
 */
import { storyPeopleShown, type FigureStoryPerson } from './FigureStoryLayout';
import { uxFitText, uxFrame, uxPager, type UxFrame, type UxInsets, type UxItem, type UxPaintSpec, type UxRect } from './UxDraw';

/** 不透明淺底對話框（白瓷面板載入前的底色） */
export const TALK_DIALOG_PAINT: UxPaintSpec = { fill: '#fbf8f0', edge: '#c9a24b', line: 4, radius: 24 };
const SHEET_PAINT: UxPaintSpec = { fill: '#fbf8f0', edge: '#c9a24b', line: 4, radius: 0 };
const RING_PAINT: UxPaintSpec = { fill: '#00000000', edge: '#d9a52e', line: 8, radius: 24 };
const DIM_PAINT: UxPaintSpec = { fill: '#000000a6', line: 0, radius: 0 };
const INK = '#17445a';
/** 白瓷圖載入前（或缺圖）的底色：白瓷細金邊／藍釉，不露深色 */
const WHITE = { fill: '#fbf8f0', edge: '#c9a24b', line: 3, radius: 24, text: INK };
const BLUE = { fill: '#2f7f9e', edge: '#c9a24b', line: 3, radius: 24, text: '#fffaf0' };

function glaze(items: UxItem[]): UxItem[] {
    return items.map((i): UxItem => (i.k === 'button' ? { ...i, paint: talkPlateOf(i.name).kind === 'main' ? BLUE : WHITE, offPaint: WHITE } : i));
}

/** 直式／橫式共用的尺寸（邏輯單位；換算後字 ≥16 css、點擊 ≥44 css） */
function sizes(p: boolean) {
    return p
        ? { font: 18, head: 56, gap: 8, tile: 64, name: 22, reply: 50, bottom: 52, backW: 110, mainW: 170 }
        : { font: 36, head: 110, gap: 8, tile: 106, name: 40, reply: 100, bottom: 106, backW: 240, mainW: 360 };
}

/** 左下返回、右下主鈕的那一列；聊天頁與送禮窗同位置 */
function bottomRow(f: UxFrame) {
    const s = sizes(f.portrait);
    const y = f.safe.y + f.safe.h - 10 - s.bottom;
    return {
        back: { x: f.safe.x + 12, y, w: s.backW, h: s.bottom },
        main: { x: f.safe.x + f.safe.w - 12 - s.mainW, y, w: s.mainW, h: s.bottom },
    };
}

export interface StreetGiftView {
    toLabel: string;
    name: string;
    headId: string;
    works: readonly { uid: string; label: string }[];
    selected: string | null;
    page: number;
    /** 按停用的送出後顯示的原因；沒有就不寫 */
    reason?: string;
    /** 看得出來的喜好；沒有就不寫 */
    hint?: string;
    listLabel: string;
    emptyLabel: string;
    makeLabel: string;
    sendLabel: string;
    backLabel: string;
}

export function streetGiftScreen(width: number, height: number, view: StreetGiftView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const s = sizes(p);
    const { x, y, w, h } = f.safe;
    const row = bottomRow(f);
    const size = p ? 18 : 36;
    const sheet: UxRect = p ? { x: x + 6, y: y + 40, w: w - 12, h: h - 44 } : { x: x + 6, y: y + 6, w: w - 12, h: h - 10 };
    const colW = p ? w - 36 : Math.round(w * 0.6);
    const colX = x + (w - colW) / 2;
    const headH = s.bottom;
    const items: UxItem[] = [
        { k: 'box', style: 'cover', paint: DIM_PAINT, x: 0, y: 0, w: f.w, h: f.h },
        { k: 'box', style: 'panel', paint: SHEET_PAINT, ...sheet },
        { k: 'head', id: view.headId, square: true, x: colX, y: sheet.y + 8, w: headH, h: headH },
        { k: 'text', text: `${view.toLabel} ${view.name}`, size: p ? 20 : 40, bold: true, color: 'ink', x: colX + headH + 12, y: sheet.y + 8, w: colW - headH - 12, h: headH },
    ];
    const reasonH = p ? 30 : 56;
    // 喜好提示佔名字下方一段（直式留兩行）
    const hintH = view.hint ? reasonH * (p ? 2 : 1) : 0;
    if (view.hint) items.push({ k: 'text', text: view.hint, size, color: 'ink', align: 'center', x: colX, y: sheet.y + headH + 12, w: colW, h: hintH });
    const top = sheet.y + headH + 16 + hintH;
    const bottom = row.back.y - 8 - reasonH;
    if (!view.works.length) {
        items.push({ k: 'text', text: view.emptyLabel, size, color: 'ink', align: 'center', x: colX, y: top + 20, w: colW, h: s.bottom });
        items.push({ k: 'button', name: 'BtnGiftMake', action: 'make', style: 'row', label: view.makeLabel, size, x: colX + (colW - s.mainW) / 2, y: top + 30 + s.bottom, w: s.mainW, h: s.bottom });
    } else {
        items.push({ k: 'text', text: view.listLabel, size, color: 'ink', x: colX, y: top, w: colW, h: reasonH });
        const listTop = top + reasonH + 4;
        const cols = p ? 1 : 2;
        const cardH = p ? 60 : 106;
        const cardW = (colW - (cols - 1) * 12) / cols;
        const fitRows = (space: number): number => Math.max(1, Math.floor((space + s.gap) / (cardH + s.gap)));
        let perPage = fitRows(bottom - listTop) * cols;
        const paged = view.works.length > perPage;
        if (paged) perPage = fitRows(bottom - listTop - s.bottom - s.gap) * cols;
        const pages = Math.max(1, Math.ceil(view.works.length / perPage));
        const page = Math.min(Math.max(0, view.page), pages - 1);
        view.works.slice(page * perPage, (page + 1) * perPage).forEach((work, i) => {
            const card = { x: colX + (i % cols) * (cardW + 12), y: listTop + Math.floor(i / cols) * (cardH + s.gap), w: cardW, h: cardH };
            const on = work.uid === view.selected;
            items.push({ k: 'button', name: `BtnGiftCard${i}`, action: `pick:${work.uid}`, style: 'row', label: work.label, size, ...card });
            if (!on) return;
            items.push({ k: 'box', style: 'line', paint: RING_PAINT, ...card });
            const m = cardH * 0.4;
            items.push({ k: 'shape', color: '#2e7d4f', stroke: p ? 5 : 10, paths: [[0.05, 0.55, 0.38, 0.85, 0.95, 0.2]], x: card.x + 14, y: card.y + (cardH - m) / 2, w: m, h: m });
        });
        if (paged) {
            uxPager(f, items, { x: colX, y: bottom - s.bottom, w: colW, h: s.bottom }, page, pages, 'BtnGiftPage');
            for (const i of items) if (i.k === 'text' && /^\d+ \/ \d+$/.test(i.text)) { i.size = size; i.color = 'ink'; }
        }
    }
    if (view.reason) items.push({ k: 'text', text: view.reason, size, color: 'red', align: 'center', x: colX, y: row.back.y - 4 - reasonH, w: colW, h: reasonH });
    items.push({ k: 'button', name: 'BtnGiftBack', action: 'back', style: 'row', icon: 'left', label: view.backLabel, size, ...row.back });
    // 沒選作品時外觀是停用，但仍可按（按下說明原因）
    if (view.works.length) items.push({ k: 'button', name: view.selected ? 'BtnGiftSend' : 'BtnGiftSendOff', action: view.selected ? 'send' : 'need', style: 'row', label: view.sendLabel, size, ...row.main });
    return { frame: f, items: glaze(items) };
}

/** 每顆按鈕套哪種白瓷：main＝藍釉主鈕，square＝頭像格，sub＝白瓷 */
export function talkPlateOf(name: string): { kind: 'main' | 'sub' | 'square'; disabled: boolean } {
    const main = name === 'BtnStoryAction0' || name === 'BtnGiftMake' || name === 'BtnGiftSend' || name === 'BtnGiftSendOff';
    return { kind: main ? 'main' : name.startsWith('BtnStoryWho') ? 'square' : 'sub', disabled: name === 'BtnGiftSendOff' };
}
