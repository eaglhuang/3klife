/**
 * CityListLayout — 州→城池名單頁（純 TS，開關預設關、尚未接線）。
 * 版面（依 Antigravity 草圖）：標題列「州名｜城池名單（共 N 城）」＋右上關閉鈕「×」；
 * 每列：勢力色點＋城名＋兵糧簡述（無資料顯示「—」）＋右側「前往」鈕；底部換頁列。
 * 點前往（或整列城名）回傳 city:id；關閉回傳 back。
 */
import { CHRONICLE_BG } from './ChronicleLayout';
import { UX_MIN, uxBackdrop, uxPhoneFrame, uxPager, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export const CITY_LIST_BG = CHRONICLE_BG;

/** 兵糧簡述沒有資料時顯示的占位字。 */
export const CITY_LIST_GRAIN_EMPTY = '—';

export interface CityListEntry {
    id: string;
    name: string;
    /** 勢力色 #RRGGBB；沒有就畫灰點 */
    color?: string;
    /** 兵糧簡述；沒有資料就省略，畫面顯示「—」 */
    grain?: string;
}

/** 底部州別導覽：前一州／後一州鈕（動作 prov:id），不關名單就能換州。 */
export interface CityListStrip {
    prev: { id: string; name: string };
    next: { id: string; name: string };
    label: string;
}

export interface CityListView {
    title: string;
    cities: readonly CityListEntry[];
    page: number;
    back: string;
    empty: string;
    strip?: CityListStrip;
    /** 橫屏雙欄（旗標預設關）；直屏不論給什麼都單欄 */
    twoColumn?: boolean;
}

/** 州別導覽列高度：至少 44，縮放後點擊區不低於 44。 */
export function cityListStripH(f: UxFrame): number {
    return Math.max(44, Math.ceil(44 / f.scale));
}

/** 每列高度：至少 52，縮放後點擊區不低於 44。 */
export function cityListRowH(f: UxFrame): number {
    return Math.max(52, Math.ceil(48 / f.scale));
}

/** 每頁幾列：依剩餘高度算，至少 1 列；有州別導覽列時多留一條。 */
export function cityListPerPage(width: number, height: number, insets?: UxInsets, stripped = false): number {
    const f = uxPhoneFrame(width, height, insets);
    const rowH = cityListRowH(f);
    const gap = 8;
    const headerH = f.portrait ? 58 : 122;
    const stripRoom = stripped ? cityListStripH(f) + gap : 0;
    // 留出底部換頁列與標題列的空間，列不能蓋到換頁列
    const room = f.safe.h - headerH - (f.portrait ? 12 : 24) - (f.portrait ? 8 : 28) - rowH - stripRoom;
    return Math.max(1, Math.floor(room / (rowH + gap)));
}

export function cityListPages(total: number, perPage: number): number {
    return Math.max(1, Math.ceil(total / Math.max(1, perPage)));
}

export function cityListScreen(width: number, height: number, view: CityListView, insets?: UxInsets): { frame: UxFrame; items: UxItem[]; pages: number } {
    const f = uxPhoneFrame(width, height, insets);
    const out = uxBackdrop(f, CITY_LIST_BG, 0.5);
    const { x, y, w, h } = f.safe;
    const p = f.portrait;
    const pad = p ? 8 : 28;
    const gap = 8;
    const headH = p ? 58 : 122;
    const tap = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const rowH = cityListRowH(f);

    // 標題列：標題靠左、關閉鈕靠右上
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH });
    const hit = Math.max(tap, Math.ceil(44 / f.scale));
    const closeW = Math.max(hit, p ? 0 : 64);
    out.push({ k: 'button', name: 'BtnCityListBack', action: 'back', style: 'dark', label: '×', size: p ? 22 : 32, x: x + w - pad - closeW, y: y + (headH - hit) / 2, w: closeW, h: hit });
    out.push({ k: 'text', text: view.title, size: p ? 18 : 44, color: 'cream', bold: true, x: x + pad, y, w: w - pad * 2 - closeW - gap, h: headH, valign: 'middle' });

    // 橫屏雙欄：每列高度不變，一頁的城數乘以欄數
    const cols = view.twoColumn && width > height ? 2 : 1;
    const perPage = cityListPerPage(width, height, insets, !!view.strip) * cols;
    const pages = cityListPages(view.cities.length, perPage);
    const page = Math.min(Math.max(0, view.page), pages - 1);
    const slice = view.cities.slice(page * perPage, page * perPage + perPage);
    const cy = y + headH + (p ? 12 : 24);
    if (slice.length === 0) {
        out.push({ k: 'text', text: view.empty, size: 15, color: 'dim', align: 'center', x: x + pad, y: cy, w: w - pad * 2, h: 30 });
    }
    // 每列：勢力色點、城名、兵糧簡述、右側前往鈕（文字占剩下的寬度，不蓋到鈕）
    const colGap = 8;
    const colW = (w - pad * 2 - (cols - 1) * colGap) / cols;
    const wide = cols > 1;
    // 雙欄的前往鈕寬度依縮放算，不低於 48 個縮放後像素（點擊區 ≥ 44）
    const goW = wide ? Math.max(96, Math.ceil(48 / f.scale)) : p ? 84 : 120;
    const textW = colW - 36 - goW - 12;
    const nameW = Math.floor(textW * 0.5);
    const grainW = textW - nameW;
    // 縮放後不低於 12px（與排版檢查一致）
    const grainSize = Math.max(p ? 14 : wide ? 20 : 26, Math.ceil(13 / f.scale));
    const nameSize = Math.max(wide ? 26 : p ? 17 : 34, Math.ceil(13 / f.scale));
    const goSize = wide ? 24 : p ? 15 : 30;
    for (let i = 0; i < slice.length; i++) {
        const c = slice[i];
        const cx = x + pad + (i % cols) * (colW + colGap);
        const ry = cy + Math.floor(i / cols) * (rowH + gap);
        out.push({ k: 'box', style: 'row', x: cx, y: ry, w: colW, h: rowH });
        out.push({ k: 'dot', x: cx + 12, y: ry + rowH / 2 - 6, w: 12, h: 12, color: c.color ?? '#9A8F7A' });
        out.push({ k: 'text', text: c.name, size: nameSize, color: 'cream', bold: true, x: cx + 36, y: ry, w: nameW, h: rowH, valign: 'middle' });
        out.push({ k: 'text', text: c.grain ?? CITY_LIST_GRAIN_EMPTY, size: grainSize, color: 'dim', x: cx + 36 + nameW, y: ry, w: grainW, h: rowH, valign: 'middle' });
        out.push({ k: 'button', name: `BtnCityList_${c.id}`, action: `city:${c.id}`, style: 'dark', label: '前往', size: goSize, x: cx + colW - goW - 6, y: ry + 2, w: goW, h: rowH - 4 });
    }
    const pagerY = y + h - pad - rowH;
    if (view.strip) {
        // 州別導覽：左右各一鈕（前一州／後一州），中間小字標示，位於換頁列上方
        const sh = cityListStripH(f);
        const sy = pagerY - gap - sh;
        const mid = p ? 96 : 160;
        const sideW = Math.floor((w - pad * 2 - mid - gap * 2) / 2);
        const labelSize = Math.max(p ? 13 : 26, Math.ceil(13 / f.scale));
        const s = view.strip;
        out.push({ k: 'button', name: 'BtnCityListPrev', action: `prov:${s.prev.id}`, style: 'dark', label: `‹ ${s.prev.name}`, size: p ? 15 : 30, x: x + pad, y: sy, w: sideW, h: sh });
        out.push({ k: 'text', text: s.label, size: labelSize, color: 'dim', align: 'center', x: x + pad + sideW + gap, y: sy, w: mid, h: sh, valign: 'middle' });
        out.push({ k: 'button', name: 'BtnCityListNext', action: `prov:${s.next.id}`, style: 'dark', label: `${s.next.name} ›`, size: p ? 15 : 30, x: x + pad + sideW + gap + mid + gap, y: sy, w: sideW, h: sh });
    }
    uxPager(f, out, { x: x + pad, y: pagerY, w: w - pad * 2, h: rowH }, page, pages, 'CityListPager');
    return { frame: f, items: out, pages };
}
