// @spec-source → 學府手機版商店（學識點商店疊層）直式版面；派工 2026-12-24，代號 B
/**
 * AcademyShopMobileLayout — 學府商店（知識商店）直式手機版面（純 TS，不依賴 cc）。
 *
 * 沿用 AcademySessionPage 的商店資料（SessionShopInput）與動作字串（shopbuy:<i>、tab、prev、next、close），
 * 只換版面，價格與購買規則都不動（價格、原價、原因都由引擎與 AcademyKnowledgeShopView 算好）。
 * 版面規則與其他學府手機頁一致：頂列標題在左、返回鈕固定右上（動作同關閉），分頁列 3 顆大鈕，
 * 每列一張全寬卡（名稱、價格、說明在左，購買鈕在右，高 ≥ 60），底部翻頁列與關閉鈕。
 * 字級以邏輯 390 寬為基準：標題 20、其餘 17 以上；按鈕高皆 ≥ 60。
 * 一頁 KNOWLEDGE_SHOP_ROW_SLOTS（5）列要全部放得下（邏輯高 720 的最小情況），否則買不到後面幾列。
 */
import { sessionClip } from './AcademySessionLayout';
import type { SessionShopInput } from './AcademySessionPageModel';
import { uxFrame, uxTextWidth, type UxFrame, type UxInsets, type UxItem, type UxRect } from './UxDraw';
import type { MobileRegion } from './AcademyMobileLayout';

const PAD = 8;
const GAP = 8;
const TAP = 60;
const FONT = 17;
const TITLE = 20;
/** 一列卡片高（5 列 + 間距要放進邏輯高 720 內） */
export const SHOP_CARD_H = 74;
/** 季節行高（兩行、字級 17 的行高 1.45） */
const SEASON_H = 50;
const BUY_W = 112;
const BUY_H = 60;

export interface AcademyShopMobileItems {
    items: UxItem[];
    regions: MobileRegion[];
}

function rectOf(x: number, y: number, w: number, h: number): UxRect { return { x, y, w, h }; }

/**
 * 商店直式版面的按鈕與文字（不含背景）。
 * backLabel：右上返回鈕的字；返回與 shop.close 同一個動作。
 */
export function academyShopMobileItems(f: UxFrame, shop: SessionShopInput, backLabel: string): AcademyShopMobileItems {
    const items: UxItem[] = [];
    const regions: MobileRegion[] = [];
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const x = sx + PAD;
    const iw = sw - PAD * 2;
    const top = sy + PAD;
    const closeAction = shop.close.action;

    // 頂列：標題與點數在左上；返回鈕固定右上
    const backW = Math.max(TAP + 36, Math.ceil(uxTextWidth(backLabel, FONT) + 40));
    const backX = x + iw - backW;
    items.push({ k: 'button', name: 'MobileBack', action: closeAction, style: 'danger', label: backLabel, size: FONT, icon: 'left', x: backX, y: top, w: backW, h: TAP });
    regions.push({ name: 'back', rect: rectOf(backX, top, backW, TAP) });
    const titleW = backX - GAP - x;
    items.push({ k: 'text', text: `${shop.title}　${shop.balance}`, size: TITLE, color: 'cream', bold: true, align: 'left', x, y: top + 2, w: titleW, h: 26 });

    // 分頁列：三顆大鈕（戰法／升學堂／花用明細），目前頁籤為亮色
    let listTop = top + TAP + GAP;
    if (shop.tabs.length > 0) {
        const tw = (iw - GAP * (shop.tabs.length - 1)) / shop.tabs.length;
        shop.tabs.forEach((t, i) => {
            const tx = x + i * (tw + GAP);
            items.push({ k: 'button', name: `MobileShopTab${i}`, action: t.action, style: t.on ? 'rowOn' : 'row', label: sessionClip(t.label, FONT, tw - 16), size: FONT, x: tx, y: listTop, w: tw, h: TAP });
            regions.push({ name: `shopTab${i}`, rect: rectOf(tx, listTop, tw, TAP) });
        });
        listTop += TAP + GAP;
    }
    // 季節行（折扣、本季花費）占全寬一行，不與返回鈕搶寬
    // 季節行可能兩行（留 2 行高，不截字）
    items.push({ k: 'text', text: shop.seasonLine, size: FONT, color: 'cream', align: 'left', wrap: true, valign: 'top', x, y: listTop, w: iw, h: SEASON_H });
    listTop += SEASON_H + GAP;

    // 底部：翻頁列（上一頁、下一頁、關閉）與頁碼
    const footY = sy + sh - PAD - TAP;
    const fw = (iw - GAP * 2) / 3;
    items.push({ k: 'button', name: 'MobileShopPrev', action: shop.prev.action, style: 'dark', label: shop.prev.label, size: FONT, disabled: !shop.prev.enabled, x, y: footY, w: fw, h: TAP });
    regions.push({ name: 'shopPrev', rect: rectOf(x, footY, fw, TAP) });
    items.push({ k: 'button', name: 'MobileShopNext', action: shop.next.action, style: 'dark', label: shop.next.label, size: FONT, disabled: !shop.next.enabled, x: x + fw + GAP, y: footY, w: fw, h: TAP });
    regions.push({ name: 'shopNext', rect: rectOf(x + fw + GAP, footY, fw, TAP) });
    items.push({ k: 'button', name: 'MobileShopClose', action: closeAction, style: 'gold', label: shop.close.label, size: FONT, x: x + (fw + GAP) * 2, y: footY, w: fw, h: TAP });
    regions.push({ name: 'shopClose', rect: rectOf(x + (fw + GAP) * 2, footY, fw, TAP) });
    const pageY = footY - GAP - 24;
    if (shop.pageInfo) items.push({ k: 'text', text: shop.pageInfo, size: FONT, color: 'cream', align: 'center', x, y: pageY, w: iw, h: 24 });

    // 列區：每列一張全寬卡；卡內左側名稱、價格、說明，右側購買鈕（高 60）
    const listBottom = pageY - GAP;
    if (shop.rows.length === 0 && shop.empty) {
        items.push({ k: 'text', text: shop.empty, size: FONT, color: 'cream', wrap: true, align: 'center', x, y: listTop + 8, w: iw, h: 52 });
    }
    const maxRows = Math.max(0, Math.floor((listBottom - listTop + GAP) / (SHOP_CARD_H + GAP)));
    shop.rows.slice(0, maxRows).forEach((row, i) => {
        const ry = listTop + i * (SHOP_CARD_H + GAP);
        const leftW = iw - BUY_W - GAP - 24;
        items.push({ k: 'box', style: 'paper', x, y: ry, w: iw, h: SHOP_CARD_H });
        items.push({ k: 'text', text: sessionClip(row.name, TITLE - 1, leftW), size: TITLE - 1, color: 'ink', bold: true, align: 'left', x: x + 12, y: ry + 3, w: leftW, h: 24 });
        const priceLine = row.orig ? `${row.price}　${row.orig}` : row.price;
        items.push({ k: 'text', text: sessionClip(priceLine, FONT, leftW), size: FONT, color: 'brown', align: 'left', x: x + 12, y: ry + 27, w: leftW, h: 20 });
        const note = row.actionEnabled ? row.note : (row.reason || row.note);
        if (note) items.push({ k: 'text', text: sessionClip(note, FONT, leftW), size: FONT, color: 'ink', align: 'left', x: x + 12, y: ry + 49, w: leftW, h: 20 });
        const bx = x + iw - 12 - BUY_W;
        const by = ry + (SHOP_CARD_H - BUY_H) / 2;
        items.push({ k: 'button', name: `MobileShopBuy${i}`, action: `shopbuy:${i}`, style: 'dark', label: sessionClip(row.actionLabel, FONT, BUY_W - 16), size: FONT, disabled: !row.actionEnabled, x: bx, y: by, w: BUY_W, h: BUY_H });
        regions.push({ name: `MobileShopBuy${i}`, rect: rectOf(bx, by, BUY_W, BUY_H) });
    });
    return { items, regions };
}

/** 直式商店的獨立排版（測試與預覽用）：回傳外框與版面，背景另由呼叫端畫 */
export function academyShopMobileScreen(width: number, height: number, insets: UxInsets, shop: SessionShopInput, backLabel: string): { frame: UxFrame; items: UxItem[]; regions: MobileRegion[] } {
    const f = uxFrame(width, height, insets);
    return { frame: f, ...academyShopMobileItems(f, shop, backLabel) };
}
