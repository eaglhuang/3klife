/**
 * CityListLayout — 州→城池名單頁（純 TS，開關預設關、尚未接線）。
 * 版面：標題列（州名＋副標「城池名單」＋返回鍵），下面一列一座城（可點），底部換頁列。
 * 一頁列不完就換頁（不做拖曳捲動）；點城回傳城池 id，返回回傳 back。
 */
import { CHRONICLE_BG } from './ChronicleLayout';
import { uxBackdrop, uxFrame, uxHeader, uxPager, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const CITY_LIST_BG = CHRONICLE_BG;

export interface CityListEntry { id: string; name: string }

export interface CityListView {
    title: string;
    sub: string;
    cities: readonly CityListEntry[];
    page: number;
    back: string;
    empty: string;
}

/** 每頁幾列：依剩餘高度算，至少 1 列。 */
export function cityListRowH(f: UxFrame): number {
    return Math.max(48, Math.ceil(44 / f.scale));
}

export function cityListPerPage(width: number, height: number, insets?: UxInsets): number {
    const f = uxFrame(width, height, insets);
    const rowH = cityListRowH(f);
    const gap = 8;
    const headerH = f.portrait ? 58 : 122;
    const pagerH = rowH;
    const room = f.safe.h - headerH - pagerH - 24;
    return Math.max(1, Math.floor(room / (rowH + gap)));
}

export function cityListPages(total: number, perPage: number): number {
    return Math.max(1, Math.ceil(total / Math.max(1, perPage)));
}

export function cityListScreen(width: number, height: number, view: CityListView, insets?: UxInsets): { frame: UxFrame; items: UxItem[]; pages: number } {
    const f = uxFrame(width, height, insets);
    const out = uxBackdrop(f, CITY_LIST_BG, 0.5);
    const { x, y, w, h } = f.safe;
    const pad = 12;
    const gap = 8;
    const rowH = cityListRowH(f);
    const top = uxHeader(f, out, { back: view.back, backName: 'BtnCityListBack', title: view.title, sub: view.sub });
    const perPage = cityListPerPage(width, height, insets);
    const pages = cityListPages(view.cities.length, perPage);
    const page = Math.min(Math.max(0, view.page), pages - 1);
    const slice = view.cities.slice(page * perPage, page * perPage + perPage);
    if (slice.length === 0) {
        out.push({ k: 'text', text: view.empty, size: 15, color: 'dim', align: 'center', x: x + pad, y: top + pad, w: w - pad * 2, h: 30 });
    }
    let cy = top + pad;
    for (const c of slice) {
        out.push({ k: 'button', name: `BtnCityList_${c.id}`, action: `city:${c.id}`, style: 'dark', label: c.name, size: 17, x: x + pad, y: cy, w: w - pad * 2, h: rowH });
        cy += rowH + gap;
    }
    uxPager(f, out, { x: x + pad, y: y + h - pad - rowH, w: w - pad * 2, h: rowH }, page, pages, 'CityListPager');
    return { frame: f, items: out, pages };
}
