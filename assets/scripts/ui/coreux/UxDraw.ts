// @spec-source → 季報信箱與日報新畫面（PROG-2-12399）
/**
 * UxDraw — 「畫面清單」：排版模組只算出要畫哪些方框、文字、大頭、圖片、按鈕，由 UxPainter 畫出來。
 * 純 TS、不依賴 cc，所以同一份清單可以單元測試，也可以直接輸出預覽圖。
 * 座標以左上角為原點、y 向下，單位是邏輯尺寸；乘上 frame.scale 才是畫面尺寸。
 *
 * Unity 對照：像 IMGUI 的指令清單，Painter 再把它對應到物件池裡的節點。
 */
import type { MaterialKind } from '../core/MaterialPlateLogic';
import type { BondRingTier } from '../../core/systems/nurture/AcademyBondRing';

export interface UxInsets { left: number; right: number; top: number; bottom: number }
export interface UxRect {
    x: number; y: number; w: number; h: number;
    /** 按壓群組：帶同名的鈕被按住時，整組下沉（UxPainter）；sinkHide＝按住時藏起（影子） */
    sink?: string; sinkHide?: boolean;
}

export type UxTextColor = 'cream' | 'dim' | 'hi' | 'ink' | 'brown' | 'red';
export type UxBoxStyle = 'cover' | 'header' | 'row' | 'rowOn' | 'rowDone' | 'paper' | 'panel' | 'tag' | 'line'
    | 'stick' | 'stickHead' | 'tube' | 'tubeBand' | 'badge' | 'bar' | 'barFill' | 'rowR' | 'rowSR' | 'rowSSR';
export type UxButtonStyle = 'dark' | 'danger' | 'gold' | 'row' | 'rowOn' | 'rowDone' | 'rowR' | 'rowSR' | 'rowSSR';

/** 覆寫外框顏色（圓角與框線同 UxStyle：橫屏單位，直屏除以 2） */
export interface UxPaintSpec { fill: string; edge?: string; line: number; radius: number }
/** paint＝覆寫 style 的顏色與外框；slant＝右緣斜切（下緣比上緣短多少）；tail＝右側中央的對話尖角長度。都沒給＝與原本相同 */
export interface UxBox extends UxRect { k: 'box'; style: UxBoxStyle; paint?: UxPaintSpec; slant?: number; tail?: number; /** 套共用材質 porcelain 的底框；載到前照 paint 畫 */ material?: MaterialKind }
export interface UxText extends UxRect {
    k: 'text'; text: string; size: number; color: UxTextColor;
    align?: 'left' | 'center' | 'right'; valign?: 'top' | 'middle'; bold?: boolean; wrap?: boolean;
    /** 覆寫文字顏色 #RRGGBB；outline＝描邊色。沒給＝與原本相同 */
    tint?: string; outline?: string;
    /** resources 下的字型路徑（TTFFont）；沒給或載入前＝系統字 */
    font?: string;
}
/** 武將大頭；id 空字串畫剪影。bond＝教官羈絆圈級（none 或沒給就不畫圈），圈畫在頭像外側 */
export interface UxHead extends UxRect { k: 'head'; id: string; faded?: boolean; bond?: BondRingTier; /** 方形金框（劇情頭像欄），不畫圓盤與性別圈 */ square?: boolean; /** 說話的人大頭：優先用半身像裁頭肩（需同時 square），缺圖才退回頭像 */ bust?: boolean; /** 圖載到之前與載不到時什麼都不畫（不畫剪影、圓盤、性別圈）；沒給＝行為不變 */ hideIfMissing?: boolean; /** 走全遊戲共用讀取器 GeneralArtView（缺圖顯示寫名字的暫代像）；沒給＝行為不變 */ shared?: boolean }
/** 圖片；portrait 疊在背景上（立繪），path 空字串＝只有立繪。framed＝裁在框內並加邊；否則鋪滿全畫面當底。
 *  miss＝圖載入失敗時改畫的紙底與名字（座標與其他項目相同） */
/** 人物剪影（沒有圖時畫）：依性別分髮型、兒童頭身較大；bust＝只畫頭肩（小頭像位置） */
export interface UxImage extends UxRect { k: 'image'; /** 裁成圓（頭像用） */ round?: boolean; /** 圖超出框時裁掉（矩形）；沒給＝行為不變 */ clip?: boolean; /** 實際載到這條路徑時壓成深褐剪影＋淡金邊（學生沒有本人圖時用）；沒給＝行為不變 */ shadowPath?: string; path: string; bright: number; framed?: boolean; portrait?: UxRect & { id: string; contain?: boolean; /** cover＝依寬放大、頂端對齊，超出框的部分由 clip 裁掉（學府入學半身像用）；沒給＝行為不變 */ cover?: boolean }; miss?: UxText; /** 備援路徑：path 載入失敗時依序改試（學府手機版用）；沒給＝行為不變 */ alts?: string[]; /** contain＝整張完整放進框（圖示用）；hero＝人物大立繪：高度貼框、寬最多 1.4 倍框寬、頂端對齊；預設 cover（內景裁中央） */ fit?: 'cover' | 'contain' | 'hero'; /** 點圖時觸發的動作（與同列按鈕同一個 action） */ action?: string; /** 色調（乘在圖上，如 '#f4d0c8'）；沒給＝行為不變 */ tint?: string; /** 繞中心轉幾度（逆時針） */ angle?: number; /** 透明度 0～1；沒給＝1 */ alpha?: number }
/**
 * 學府圖示（心情臉、五維圖示）；group／key 對照 academy-icon-map.json。
 * 圖還沒載入或缺圖時改畫 miss 文字（座標與圖示相同），不報錯、不留空格。
 */
export type UxIconGroup = 'stat' | 'training' | 'mood' | 'outing';
export interface UxIcon extends UxRect { k: 'icon'; group: UxIconGroup; key: string; faded?: boolean; miss?: UxText }
export interface UxButton extends UxRect {
    k: 'button'; name: string; action: string; style: UxButtonStyle;
    label?: string; sub?: string; size?: number; icon?: 'left' | 'right'; disabled?: boolean;
    /** 標籤可換行（置中，行高 UX_LINE；文字框高度用按鈕內高）；預設 false＝單行，行為不變 */
    wrap?: boolean;
    /** 第二行（sub）字級；沒給就用畫面預設（直屏 13、橫屏 29） */
    subSize?: number;
    /** 標籤左側的小圖示（Graphics 畫：勾、叉、快轉）；沒給＝不畫，與原本相同 */
    mark?: UxButtonMark;
    /** 覆寫按鈕顏色與外框（停用時不套用） */
    paint?: UxPaintSpec & { text: string; sub?: string };
    /** 停用時的顏色；沒給＝全遊戲共用的停用樣式 */
    offPaint?: UxPaintSpec & { text: string; sub?: string };
    /** 套共用材質（MaterialPlate 的白瓷 porcelain）；材質圖載到前或載不到時照 paint 畫。沒給＝與原本相同 */
    material?: MaterialKind;
    /** 材質圖染色與字色（危險確認鈕用）；沒給＝原色 */
    materialTint?: { plate: string; ink: string; shadow: string };
    /** 材質表的 id；沒給＝porcelain */
    materialId?: string;
    /** 畫成停用材質但仍可按（按了由呼叫端說明原因） */
    dim?: boolean;
}
export type UxButtonMark = 'check' | 'cross' | 'ffwd';
/** 有 mark 時標籤右移量與圖示邊長（設計單位）：Painter 與版面算寬度共用 */
export function uxMarkSize(size: number): number { return size * 0.9; }
/** 實心圓點（勢力色點等）；color 為 #RRGGBB */
export interface UxDot extends UxRect { k: 'dot'; color: string }
/** 向量圖示：paths 是 0～1 的折線 [x,y,x,y…]（左上原點）；有 stroke＝描線，沒有＝填滿 */
export interface UxShape extends UxRect { k: 'shape'; color: string; paths: ReadonlyArray<ReadonlyArray<number>>; stroke?: number }
export type UxItem = UxBox | UxText | UxHead | UxImage | UxButton | UxDot | UxIcon | UxShape;

export interface UxFrame {
    portrait: boolean;
    scale: number;
    /** 邏輯寬高（含安全區） */
    w: number; h: number;
    /** 扣掉安全區後可以放東西的範圍 */
    safe: UxRect;
}

/** 字與按鈕下限（邏輯尺寸）：換算到 667×375、800×360、360×800 的手機上仍有 12px 與 44px */
export const UX_MIN = { landscape: { font: 29, tap: 106 }, portrait: { font: 13, tap: 48 } } as const;
const NO_INSETS: UxInsets = { left: 0, right: 0, top: 0, bottom: 0 };

export function uxFrame(width: number, height: number, insets: UxInsets = NO_INSETS): UxFrame {
    const portrait = height > width;
    const innerW = Math.max(1, width - insets.left - insets.right);
    const innerH = Math.max(1, height - insets.top - insets.bottom);
    const scale = portrait ? Math.min(innerW / 390, innerH / 720) : Math.min(innerW / 1600, innerH / 816);
    return {
        portrait, scale, w: width / scale, h: height / scale,
        safe: { x: insets.left / scale, y: insets.top / scale, w: innerW / scale, h: innerH / scale },
    };
}

/** 手機短邊的 CSS px */
const PHONE_SHORT_CSS = 390;

/** 一個邏輯單位在手機上是幾個 CSS px。版面拿到的寬高可能是設計單位（短邊 1080）或本來就是 CSS px（短邊 390 上下） */
export function uxCssPerUnit(f: UxFrame): number {
    return f.scale * Math.min(1, PHONE_SHORT_CSS / (Math.min(f.w, f.h) * f.scale));
}

/**
 * 只排了直式（或橫式字太小）的清單頁在橫拿時用：邏輯單位約等於 CSS px（直式字級 13 就是 13px），
 * 用直式樣式鋪滿橫畫面。直式與方形同 uxFrame。
 */
export function uxPhoneFrame(width: number, height: number, insets: UxInsets = NO_INSETS): UxFrame {
    if (height >= width) return uxFrame(width, height, insets);
    const innerW = Math.max(1, width - insets.left - insets.right);
    const innerH = Math.max(1, height - insets.top - insets.bottom);
    const scale = Math.min(innerH / PHONE_SHORT_CSS, innerW / 720);
    const safe = { x: insets.left / scale, y: insets.top / scale, w: innerW / scale, h: innerH / scale };
    return { portrait: true, scale, w: width / scale, h: height / scale, safe };
}

/**
 * 只有直式版面的頁面在橫拿時用：照直式排在畫面中間一欄（寬＝高×9/16），滿版底圖與全畫面點擊層仍鋪滿。
 * 直式與方形原樣交給 build。
 */
export function uxPortraitColumn(
    width: number, height: number, insets: UxInsets,
    build: (width: number, height: number, insets: UxInsets) => { frame: UxFrame; items: UxItem[] },
): { frame: UxFrame; items: UxItem[] } {
    if (height >= width) return build(width, height, insets);
    const inner = build(Math.round(height * 9 / 16), height, { left: 0, right: 0, top: insets.top, bottom: insets.bottom });
    const f = inner.frame;
    const w = width / f.scale;
    const dx = (w - f.w) / 2;
    const shift = <T extends UxRect>(r: T): T => ({ ...r, x: r.x + dx });
    const items = inner.items.map((i): UxItem => {
        if (i.x <= 0 && i.y <= 0 && i.w >= f.w && i.h >= f.h) return { ...i, x: 0, w };
        if (i.k === 'image') return { ...shift(i), ...(i.portrait ? { portrait: shift(i.portrait) } : {}), ...(i.miss ? { miss: shift(i.miss) } : {}) };
        if (i.k === 'icon') return { ...shift(i), ...(i.miss ? { miss: shift(i.miss) } : {}) };
        return shift(i);
    });
    return { frame: { ...f, w, safe: shift(f.safe) }, items };
}

/** 估算字寬：全形算 1、半形算 0.58（略為高估，寧可先換行） */
export function uxTextWidth(text: string, size: number): number {
    let cells = 0;
    for (const ch of text) cells += (ch.codePointAt(0) ?? 0) < 0x2e80 ? 0.58 : 1;
    return cells * size;
}

export const UX_LINE = 1.45;

/**
 * 英文等拉丁字長句：單行縮字會低於原字級 floor 倍時改成可換行。
 * 含中日韓字（含全形標點）一律回 false，那些語系的版面維持原樣。
 */
export function uxNeedsLatinWrap(text: string, size: number, width: number, floor = 0.8): boolean {
    return !/[\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(text) && uxTextWidth(text, size) * floor > width;
}

/** 按鈕內側留白（設計單位）：直式 12、橫式 28；畫按鈕字與版面算寬度共用這一份 */
export const UX_BUTTON_PAD = { portrait: 12, landscape: 28 } as const;
/** 按鈕標籤可用寬度（扣掉內距）；UxPainter 與版面計算都用這個 */
export function uxButtonInnerW(w: number, portrait: boolean): number {
    return w - (portrait ? UX_BUTTON_PAD.portrait : UX_BUTTON_PAD.landscape);
}

/** 文字點陣倍率：字以「實際像素」產生（字級×倍率），節點再縮回 1/倍率；下限 1（縮小顯示維持現行字級），上限 3 避免貼圖過大 */
export const UX_TEXT_RASTER_MAX = 3;
/** 引擎文字畫布上限 2048，超過只截畫布不縮框，字會被左右拉寬；留一點給描邊內距 */
export const UX_TEXT_CANVAS_MAX = 2000;
/** w、h 是文字框邏輯尺寸；框太大時倍率往下壓（可低於 1），讓框×倍率不超過畫布上限 */
export function uxTextRaster(scale: number, w = 0, h = 0): number {
    const k = Math.min(Math.max(scale, 1), UX_TEXT_RASTER_MAX);
    return Math.min(k, UX_TEXT_CANVAS_MAX / Math.max(1, w, h));
}

/** 估算換行後的行數；每行留一個字的空間給標點避頭尾 */
export function uxLineCount(text: string, size: number, width: number): number {
    const usable = Math.max(size, width - size * 0.6);
    return text.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(uxTextWidth(line, size) / usable)), 0);
}

/** 從大字往小字試，回傳放得下的字級與高度；連最小字都放不下時 fits 為 false */
export function uxFitText(text: string, width: number, maxHeight: number, size: number, min: number): { size: number; height: number; fits: boolean } {
    for (let s = size; ; s = Math.max(min, s - 1)) {
        const height = Math.ceil(uxLineCount(text, s, width) * s * UX_LINE);
        if (height <= maxHeight) return { size: s, height, fits: true };
        if (s <= min) return { size: min, height: maxHeight, fits: false };
    }
}

/** BigImageCache 的載入器會自己補 `/spriteFrame`；帶著尾巴的路徑（sceneArtPath、學府圖示表）要先去掉，否則載兩層而失敗 */
export function uxImageStem(path: string): string {
    return path.replace(/\/spriteFrame$/, '');
}

/** 整頁底：先鋪深色，背景圖還在載入時不會透出後面的大廳 */
export function uxBackdrop(f: UxFrame, path: string, bright = 0.42): UxItem[] {
    const full = { x: 0, y: 0, w: f.w, h: f.h };
    return [{ k: 'box', style: 'cover', ...full }, { k: 'image', path, bright, ...full }];
}

/** 上方標題列：返回鈕、標題、一行說明，右邊可放一項資源或一顆按鈕（兩者擇一）。回傳內容區起點 y */
export function uxHeader(f: UxFrame, out: UxItem[], o: { back: string; backName: string; title: string; sub: string; right?: { label: string; value: string }; button?: { name: string; action: string; label: string } }): number {
    const p = f.portrait;
    const h = p ? 58 : 122;
    const { x, y, w } = f.safe;
    const tap = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const font = p ? 14 : 32;
    const pad = p ? 8 : 28;
    const btnW = Math.ceil(uxTextWidth(o.back, font) + (p ? 34 : 88));
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + h });
    out.push({ k: 'button', name: o.backName, action: 'back', style: 'dark', icon: 'left', label: o.back, size: font, x: x + pad, y: y + (h - tap) / 2, w: btnW, h: tap });
    const tx = x + pad + btnW + (p ? 10 : 28);
    let tw = x + w - pad - tx;
    if (o.button) {
        const bw = Math.ceil(uxTextWidth(o.button.label, font) + (p ? 24 : 70));
        out.push({ k: 'button', name: o.button.name, action: o.button.action, style: 'dark', label: o.button.label, size: font, x: x + w - pad - bw, y: y + (h - tap) / 2, w: bw, h: tap });
        tw = x + w - pad - bw - (p ? 10 : 28) - tx;
    } else if (o.right) {
        const size = p ? 15 : 36;
        const valueW = Math.ceil(uxTextWidth(o.right.value, size)) + 4;
        const labelW = Math.ceil(uxTextWidth(o.right.label, size - (p ? 2 : 6))) + (p ? 6 : 14);
        const vx = x + w - pad - valueW;
        out.push({ k: 'text', text: o.right.label, size: size - (p ? 2 : 6), color: 'dim', x: vx - labelW, y, w: labelW, h });
        out.push({ k: 'text', text: o.right.value, size, bold: true, color: 'hi', align: 'right', x: vx, y, w: valueW, h });
        tw = vx - labelW - (p ? 6 : 20) - tx;
    }
    out.push({ k: 'text', text: o.title, size: p ? 18 : 44, color: 'cream', bold: true, x: tx, y: y + (p ? 5 : 8), w: tw, h: p ? 26 : 60 });
    out.push({ k: 'text', text: o.sub, size: p ? 13 : 29, color: 'dim', x: tx, y: y + (p ? 31 : 68), w: tw, h: p ? 20 : 44 });
    return y + h + (p ? 12 : 24);
}

/** 換頁列：左右箭頭加頁碼；第一頁不能往前、最後一頁不能往後 */
export function uxPager(f: UxFrame, out: UxItem[], r: UxRect, page: number, pages: number, name: string): void {
    const bw = f.portrait ? 72 : 150;
    out.push({ k: 'button', name: `${name}Prev`, action: 'page:-1', style: 'dark', icon: 'left', disabled: page <= 0, x: r.x, y: r.y, w: bw, h: r.h });
    out.push({ k: 'text', text: `${page + 1} / ${pages}`, size: f.portrait ? 15 : 32, color: 'cream', align: 'center', x: r.x + bw, y: r.y, w: r.w - bw * 2, h: r.h });
    out.push({ k: 'button', name: `${name}Next`, action: 'page:1', style: 'dark', icon: 'right', disabled: page >= pages - 1, x: r.x + r.w - bw, y: r.y, w: bw, h: r.h });
}

/** 整張放進框內、置中（不裁切）：回傳圖片要畫的矩形 */
export function uxContain(box: UxRect, imageW: number, imageH: number): UxRect {
    const s = Math.min(box.w / imageW, box.h / imageH);
    return { w: imageW * s, h: imageH * s, x: box.x + (box.w - imageW * s) / 2, y: box.y + (box.h - imageH * s) / 2 };
}

/** 鋪滿（cover）：回傳圖片要畫的矩形，置中、可能超出 box */
export function uxCover(box: UxRect, imageW: number, imageH: number): UxRect {
    const s = Math.max(box.w / imageW, box.h / imageH);
    return { w: imageW * s, h: imageH * s, x: box.x + (box.w - imageW * s) / 2, y: box.y + (box.h - imageH * s) / 2 };
}

/** 道具或裝備的圖：有圖放圖，沒有圖或載入失敗就在同一格寫名字；名字太長放不下時只寫第一個字 */
export function uxItemIcon(f: UxFrame, out: UxItem[], icon: string | null, name: string, r: UxRect): void {
    const min = f.portrait ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    // 字放在下面七成，角落的數量與「鎖」標籤不會蓋到它
    const area = { x: r.x + r.w * 0.06, y: r.y + r.h * 0.3, w: r.w * 0.88, h: r.h * 0.68 };
    const fit = uxFitText(name, area.w, area.h, Math.max(min, Math.floor(r.h * 0.26)), min);
    const look = { k: 'text', bold: true, color: 'brown', align: 'center', valign: 'middle' } as const;
    const miss: UxText = name && fit.fits
        ? { ...look, text: name, size: fit.size, wrap: true, ...area }
        : { ...look, text: Array.from(name)[0] ?? '?', size: Math.floor(r.h * 0.5), ...area };
    if (icon) { out.push({ k: 'image', path: icon, bright: 1, miss, ...r }); return; }
    out.push({ k: 'box', style: 'paper', ...r }, miss);
}

/** 把一頁放得下的列數與是否要換頁一次算好 */
export function uxRows(total: number, height: number, rowH: number, gap: number, pagerH: number): { perPage: number; pages: number } {
    const all = Math.max(1, Math.floor((height + gap) / (rowH + gap)));
    if (total <= all) return { perPage: all, pages: 1 };
    const perPage = Math.max(1, Math.floor((height - pagerH) / (rowH + gap)));
    return { perPage, pages: Math.ceil(total / perPage) };
}

/** 人物立繪（2:3），cx 為中線、bottom 為腳底 */
export function uxHero(id: string, cx: number, bottom: number, h: number): UxItem {
    const r = { x: cx - h / 3, y: bottom - h, w: h * 2 / 3, h };
    return { k: 'image', path: '', bright: 1, ...r, portrait: { id, ...r } };
}

/** 某個人說一句話的紙卡 */
export function uxSay(f: UxFrame, out: UxItem[], r: UxRect, name: string, text: string): void {
    const p = f.portrait;
    const padX = p ? 14 : 30;
    const nameH = p ? 22 : 44;
    const fit = uxFitText(text, r.w - padX * 2, r.h - nameH - (p ? 12 : 20), p ? 15 : 34, p ? UX_MIN.portrait.font : UX_MIN.landscape.font);
    const y = r.y + (r.h - nameH - fit.height) / 2;
    out.push({ k: 'box', style: 'paper', ...r });
    out.push({ k: 'text', text: name, size: p ? 15 : 32, bold: true, color: 'brown', x: r.x + padX, y, w: r.w - padX * 2, h: nameH });
    out.push({ k: 'text', text, size: fit.size, color: 'ink', wrap: true, valign: 'top', x: r.x + padX, y: y + nameH, w: r.w - padX * 2, h: fit.height });
}
