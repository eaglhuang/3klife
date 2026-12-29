// @spec-source → 市井大街店門前「這裡有誰」清單（PROG-2-12457 第三批）
/**
 * ShopRosterLayout — 點店門先看店裡有誰（純 TS）：底圖是這家店的場景圖；清單框跟著人數長高，
 * 貼在下方「進去」「離開」兩個鈕上面，上半露出店面。橫屏左邊店景、右邊清單。
 * 沒人在店裡就寫店主在忙什麼，附店主位置（沒有大頭就用姓氏字牌）。字串由呼叫端備好（已翻譯）。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_LINE, UX_MIN, uxButtonInnerW, uxFitText, uxFrame, uxLineCount, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface ShopRosterRow { id: string; name: string; activity: string | null }

/** 店門頁底部直接放的大按鈕：play＝進店玩一次，look＝進店看看（兩顆左右；只有一顆時寬滿）。 */
export interface ShopRosterDirect { action: string; label: string; /** 有值＝大按鈕（上方放示意圖：玩法圖示或店景）；沒有＝其他入口小按鈕（與關閉並排在最下一列） */ icon?: string; /** 灰階不能按（例：店裡沒有家臣，打工鈕） */ disabled?: boolean }

/** 玩一次的示意圖：有對應玩法圖示的店用圖示，沒有的（裁切內景）回傳 null，由呼叫端退回店景圖 */
export const SHOP_ROSTER_PLAY_ICON: Record<string, string> = {
    mkt_smithy: 'life/skill-art/smithing',
    mkt_inn: 'life/skill-art/cooking_brew',
    mkt_bookshop: 'life/skill-art/chess_art',
    mkt_teahouse: 'life/skill-art/music_tea',
    mkt_grocery: 'life/skill-art/foraging',
};
export function shopRosterPlayIcon(venueId: string): string | null {
    return SHOP_ROSTER_PLAY_ICON[venueId] ?? null;
}

/** 上方空場景站的全身小人：path＝全身圖（沒有全身圖的人不放進來） */
export interface ShopRosterFigure { path: string; action?: string }
export const SHOP_ROSTER_FIGURE_MAX = 5;

export interface ShopRosterView {
    /** 目前在店裡的人全身小人（只畫前 5 位）；沒給或空＝版面與原本相同 */
    figures?: ShopRosterFigure[];
    /** 這家店的場景圖（life/scenes 下的 path，含 /texture） */
    bg: string;
    shopName: string;
    /** 副標：「店裡有 N 位」或「店裡沒人」 */
    sub: string;
    rows: ShopRosterRow[];
    /** 沒人在店裡時，店主在忙什麼（一句） */
    keeperLine: string;
    /** 店主的姓氏字牌（缺大頭時用） */
    keeperSurname: string;
    more: (n: number) => string;
    idle: string;
    enterLabel: string;
    leaveLabel: string;
    /** 有值時底部改放這些大按鈕＋一顆關閉鈕，不放舊的「進去／離開」 */
    direct?: ShopRosterDirect[];
    closeLabel?: string;
    /** 有值＝分頁附圖版面（額外入口 ≥3）：一頁最多 4 顆附圖大按鈕（tiles 必須都有 icon）；pages>1 時底列多一顆「更多」換頁 */
    paged?: { tiles: ShopRosterDirect[]; page: number; pages: number; moreLabel: string };
}

/** 分頁版面一頁的格數（一頁最多 4 顆；不足 4 顆時照位置靠左上排）；直式 2×2，橫式一排四格 */
export const SHOP_ROSTER_TILE_SLOTS = 4;
/** 分頁格的字級（CSS px）：固定 14，放不下就加高按鈕，不縮字 */
export const SHOP_ROSTER_TILE_FONT_CSS = 14;

export function shopRosterScreen(width: number, height: number, view: ShopRosterView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: view.bg, bright: 0.85, x: 0, y: 0, w: f.w, h: f.h },
    ];
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    // 字最小 12 實際 px（窄螢幕上 UX_MIN 的設計單位字會低於 12 px）
    const min = Math.max(p ? UX_MIN.portrait.font : UX_MIN.landscape.font, 12 / f.scale);
    const gap = 8;
    const paged = view.paged && view.paged.tiles.length > 0 ? view.paged : null;
    const direct = !paged && view.direct && view.direct.length > 0 ? view.direct : null;
    // CSS px（= 畫布短邊 ÷ 390）換成設計單位：畫布 px = css × 短邊/390，設計單位 = 畫布 px ÷ 縮放
    const css = (v: number): number => (v * Math.min(width, height) / 390) / f.scale;
    // 按鈕最小 44 CSS px，且不小於 44 實際 px（與 checkUxScreen 的點擊下限一致）
    const closeH = Math.max(css(44), 44 / f.scale);
    const heroes = direct ? direct.filter((d) => d.icon !== undefined) : [];
    const extras = direct ? direct.filter((d) => d.icon === undefined) : [];
    const btnH = direct ? css(56) : (p ? 58 : 100);
    const closeY = bottom - css(8) - closeH;
    const btnY = direct ? (heroes.length > 0 ? closeY - css(8) - btnH : closeY) : bottom - (p ? 16 : 22) - btnH;
    const between = p ? 10 : 20;
    // 標題：一條深色帶，在最上面（不再放返回鈕，離開只留下方那個）
    const headH = p ? 58 : 110;
    out.push({ k: 'box', style: 'header', x: 0, y: 0, w: f.w, h: y + headH });
    out.push({ k: 'text', text: view.shopName, size: p ? 18 : 36, bold: true, color: 'hi', x: x + 14, y: y + 6, w: w - 28, h: headH * 0.5 - 6 });
    out.push({ k: 'text', text: view.sub, size: min, color: 'cream', x: x + 14, y: y + headH * 0.5, w: w - 28, h: headH * 0.42 });

    // 清單欄：橫屏在右半，直屏整寬（直屏上半露出店面）
    const col = p ? { x: x + 12, w: w - 24 } : { x: x + w * 0.5, w: w * 0.5 - 12 };
    // 直接按鈕模式：示意圖在按鈕上方（間距 4 CSS px），名單框底邊要讓出圖的高度
    // 示意圖：直式有空間時 72 CSS px，橫式 48；名單仍要至少兩列（測試守住）
    const iconH = heroes.length > 0 ? (p ? css(72) : css(48)) : 0;
    const iconY = heroes.length > 0 ? btnY - css(4) - iconH : btnY;
    // 分頁版面：附圖格（圖＋按鈕）在底列上面，直式 2×2、橫式一排四格；格數不足照位置靠左上排
    const cols = p ? 2 : SHOP_ROSTER_TILE_SLOTS;
    const rowsN = Math.ceil(SHOP_ROSTER_TILE_SLOTS / cols);
    const tgap = css(6);
    const rowGap = css(6);
    const tw = (col.w - tgap * (cols - 1)) / cols;
    const tileFont = css(SHOP_ROSTER_TILE_FONT_CSS);
    // 按鈕高：至少 44 CSS px；字換行多時加高（與 UxPainter 的換行標籤同一個內寬、行高 UX_LINE）
    let tileBtnH = closeH;
    if (paged) {
        const innerW = uxButtonInnerW(tw, p);
        for (const d of paged.tiles) {
            const lines = uxLineCount(d.label, tileFont, innerW);
            tileBtnH = Math.max(tileBtnH, Math.ceil(lines * tileFont * UX_LINE) + 6);
        }
    }
    const rowH0 = p ? 74 : 96;
    const pad0 = 14;
    const gridH = (imgH: number): number => rowsN * (imgH + css(4) + tileBtnH) + (rowsN - 1) * rowGap;
    const gridTopOf = (imgH: number): number => closeY - css(8) - gridH(imgH);
    // 圖高：直式 56、橫式 52 CSS px；名單放不下至少一列就降到最低 40 CSS px
    let tileImgH = paged ? (p ? css(56) : css(52)) : 0;
    if (paged) {
        const minImg = css(40);
        while (tileImgH > minImg && gridTopOf(tileImgH) - gap - (y + headH + gap) < rowH0 + pad0 * 2) tileImgH = Math.max(minImg, tileImgH - css(4));
    }
    const gridTop = paged ? gridTopOf(tileImgH) : 0;
    const panelBottom = paged ? gridTop - gap : iconY - gap;
    // 橫屏列高 96（原 110）：底部多了示意圖，要讓名單仍至少露出兩列＋「還有 N 位」那行
    const rowH = rowH0;
    const pad = pad0;
    const rowsNeeded = view.rows.length > 0 ? view.rows.length : 1;
    const contentH = pad * 2 + rowsNeeded * rowH + (rowsNeeded - 1) * gap;
    // 人數多時框撐到最高（不超過標題帶下方），超出的列改成「還有 N 位」
    const figures = (view.figures ?? []).slice(0, SHOP_ROSTER_FIGURE_MAX);
    const stageTop = y + headH + gap;
    let maxPanelH = panelBottom - stageTop;
    // 直屏：有小人就在上方讓出一塊站位，但清單至少留兩列＋「還有 N 位」
    if (p && figures.length > 0) {
        const minPanel = pad * 2 + Math.min(rowsNeeded, 3) * (rowH + gap) - gap;
        maxPanelH = Math.min(maxPanelH, Math.max(minPanel, maxPanelH - css(130) - gap));
    }
    const panelH = Math.min(contentH, maxPanelH);
    const panelTop = panelBottom - panelH;
    out.push({ k: 'box', style: 'panel', x: col.x - 14, y: panelTop, w: col.w + 28, h: panelH });

    // 小人站位：直屏在清單框上方，橫屏在左半；不蓋清單與按鈕，站不下就不畫
    if (figures.length > 0) {
        const left = x + 8;
        const areaW = p ? w - 16 : col.x - 22 - left;
        const floor = p ? panelTop - gap : bottom - css(8);
        const stageH = floor - stageTop;
        const slot = Math.min(areaW / figures.length, css(100));
        if (stageH >= css(64)) {
            const fh = Math.min(stageH, slot * 1.8);
            const start = left + (areaW - slot * figures.length) / 2;
            figures.forEach((d, i) => out.push({ k: 'image', path: d.path, bright: 1, fit: 'contain', action: d.action, x: start + i * slot, y: floor - fh, w: slot, h: fh }));
        }
    }

    const fitRows = Math.max(1, Math.floor((panelH - pad * 2 + gap) / (rowH + gap)));
    const hasMore = view.rows.length > fitRows;
    const shown = hasMore ? fitRows - 1 : view.rows.length;
    let cy = panelTop + pad;
    if (view.rows.length === 0) {
        // 沒人：店主那句＋姓氏字牌
        const tagW = p ? 56 : 96;
        out.push({ k: 'box', style: 'tag', x: col.x + 8, y: cy + (rowH - tagW) / 2, w: tagW, h: tagW });
        out.push({ k: 'text', text: view.keeperSurname, size: p ? 22 : 40, bold: true, color: 'ink', align: 'center', valign: 'middle', x: col.x + 8, y: cy + (rowH - tagW) / 2, w: tagW, h: tagW });
        const tx = col.x + 8 + tagW + 14;
        const tw = col.x + col.w - 14 - tx;
        const fit = uxFitText(view.keeperLine, tw, rowH - 16, p ? 17 : 32, min);
        out.push({ k: 'text', text: view.keeperLine, size: fit.size, color: 'cream', wrap: true, valign: 'middle', x: tx, y: cy + (rowH - fit.height) / 2, w: tw, h: fit.height });
    }
    for (const row of view.rows.slice(0, shown)) {
        const rpad = p ? 10 : 22;
        const head = Math.min(p ? 56 : 88, rowH - 14);
        const tx = col.x + rpad + head + (p ? 10 : 20);
        const tw = col.x + col.w - rpad - tx;
        out.push({ k: 'box', style: 'row', x: col.x, y: cy, w: col.w, h: rowH });
        out.push({ k: 'head', id: row.id, square: true, x: col.x + rpad, y: cy + (rowH - head) / 2, w: head, h: head });
        const nameH = p ? 24 : 40;
        const lineH = p ? 22 : 36;
        const ty = cy + (rowH - nameH - lineH) / 2;
        out.push({ k: 'text', text: row.name, size: p ? 17 : 32, bold: true, color: 'cream', x: tx, y: ty, w: tw, h: nameH });
        const act = row.activity ?? view.idle;
        const fit = uxFitText(act, tw, lineH, p ? 15 : 28, min);
        out.push({ k: 'text', text: act, size: fit.size, color: 'dim', x: tx, y: ty + nameH, w: tw, h: lineH });
        cy += rowH + gap;
    }
    if (hasMore) {
        out.push({ k: 'text', text: view.more(view.rows.length - shown), size: p ? 15 : 28, color: 'hi', x: col.x + 12, y: cy, w: col.w - 24, h: p ? 26 : 40 });
    }

    if (paged) {
        paged.tiles.forEach((d, i) => {
            const c = i % cols;
            const r = Math.floor(i / cols);
            const tx = col.x + c * (tw + tgap);
            const ty = gridTop + r * (tileImgH + css(4) + tileBtnH + rowGap);
            const fit = (d.icon ?? '').indexOf('life/skill-art/') === 0 ? 'contain' : 'cover';
            out.push({ k: 'image', framed: true, path: d.icon ?? view.bg, bright: 1, fit, action: d.action, x: tx, y: ty, w: tw, h: tileImgH });
            out.push({ k: 'button', name: `BtnRosterTile${i}`, action: d.action, style: i === 0 && !d.disabled ? 'gold' : 'dark', label: d.label, size: tileFont, wrap: true, disabled: d.disabled, x: tx, y: ty + tileImgH + css(4), w: tw, h: tileBtnH });
        });
        const bottomRow: { name: string; action: string; label: string }[] = [];
        if (paged.pages > 1) bottomRow.push({ name: 'BtnRosterMore', action: 'more', label: paged.moreLabel });
        bottomRow.push({ name: 'BtnRosterClose', action: 'leave', label: view.closeLabel ?? view.leaveLabel });
        const rw = (col.w - between * (bottomRow.length - 1)) / bottomRow.length;
        bottomRow.forEach((d, i) => out.push({ k: 'button', name: d.name, action: d.action, style: 'dark', label: d.label, size: css(16), x: col.x + i * (rw + between), y: closeY, w: rw, h: closeH }));
    } else if (direct) {
        // 示意圖與按鈕底下先鋪一塊底板（清單框底到按鈕頂），縮圖與框之間不露出底圖
        if (heroes.length > 0) out.push({ k: 'box', style: 'panel', x: col.x - 14, y: iconY - gap, w: col.w + 28, h: btnY - (iconY - gap) });
        // 大按鈕（有示意圖）左右並排；其他入口與關閉並排在最下一列，字 ≥14 CSS px
        const hbw = heroes.length === 2 ? (col.w - between) / 2 : col.w;
        heroes.forEach((d, i) => {
            const x = col.x + i * (hbw + between);
            const fit = (d.icon ?? '').indexOf('life/skill-art/') === 0 ? 'contain' : 'cover';
            out.push({ k: 'image', framed: true, path: d.icon ?? view.bg, bright: 1, fit, action: d.action, x, y: iconY, w: hbw, h: iconH });
            const two = d.label.indexOf('\n') >= 0; // 兩行字（打工鈕）縮小並換行
            out.push({ k: 'button', name: `BtnRosterHero${i}`, action: d.action, style: 'gold', label: d.label, disabled: d.disabled, size: two ? uxFitText(d.label, uxButtonInnerW(hbw, p), btnH - 6, css(16), min).size : css(18), wrap: two, x, y: btnY, w: hbw, h: btnH });
        });
        const row: { name: string; action: string; label: string; style: 'dark' | 'gold' }[] = [
            ...extras.map((d, i) => ({ name: `BtnRosterExtra${i}`, action: d.action, label: d.label, style: 'dark' as const })),
            { name: 'BtnRosterClose', action: 'leave', label: view.closeLabel ?? view.leaveLabel, style: 'dark' as const },
        ];
        const rw = (col.w - between * (row.length - 1)) / row.length;
        row.forEach((d, i) => out.push({ k: 'button', name: d.name, action: d.action, style: d.style, label: d.label, size: css(16), x: col.x + i * (rw + between), y: closeY, w: rw, h: closeH }));
    } else {
        const bw = (col.w - between) / 2;
        out.push({ k: 'button', name: 'BtnRosterEnter', action: 'enter', style: 'gold', label: view.enterLabel, size: p ? 20 : 40, x: col.x, y: btnY, w: bw, h: btnH });
        out.push({ k: 'button', name: 'BtnRosterLeave', action: 'leave', style: 'dark', label: view.leaveLabel, size: p ? 17 : 36, x: col.x + bw + between, y: btnY, w: bw, h: btnH });
    }
    return { frame: f, items: out };
}
