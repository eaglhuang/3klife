// @spec-source → 市井大街店門前「這裡有誰」清單（PROG-2-12457 第三批）
/**
 * ShopRosterLayout — 點店門先看店裡有誰（純 TS）：底圖是這家店的場景圖；清單框跟著人數長高，
 * 貼在下方「進去」「離開」兩個鈕上面，上半露出店面。橫屏左邊店景、右邊清單。
 * 沒人在店裡就寫店主在忙什麼，附店主位置（沒有大頭就用姓氏字牌）。字串由呼叫端備好（已翻譯）。
 * Unity 對照：一份 RectTransform 佈局，輸出給 UxPainter 畫。
 */
import { UX_MIN, uxFitText, uxFrame, type UxFrame, type UxInsets, type UxItem } from './UxDraw';

export interface ShopRosterRow { id: string; name: string; activity: string | null }

/** 店門頁底部直接放的大按鈕：play＝進店玩一次，look＝進店看看（兩顆左右；只有一顆時寬滿）。 */
export interface ShopRosterDirect { action: string; label: string; /** 有值＝大按鈕（上方放示意圖：玩法圖示或店景）；沒有＝其他入口小按鈕（與關閉並排在最下一列） */ icon?: string }

/** 玩一次的示意圖：有對應玩法圖示的店用圖示，沒有的（裁切內景）回傳 null，由呼叫端退回店景圖 */
export const SHOP_ROSTER_PLAY_ICON: Record<string, string> = {
    mkt_smithy: 'life/skill-art/smithing',
    mkt_inn: 'life/skill-art/cooking_brew',
    mkt_bookshop: 'life/skill-art/chess_art',
    mkt_teahouse: 'life/skill-art/music_tea',
    mkt_grocery: 'life/skill-art/play/ingredient_vegetable',
};
export function shopRosterPlayIcon(venueId: string): string | null {
    return SHOP_ROSTER_PLAY_ICON[venueId] ?? null;
}

export interface ShopRosterView {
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
}

export function shopRosterScreen(width: number, height: number, view: ShopRosterView, insets?: UxInsets): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const out: UxItem[] = [
        { k: 'box', style: 'cover', x: 0, y: 0, w: f.w, h: f.h },
        { k: 'image', path: view.bg, bright: 0.85, x: 0, y: 0, w: f.w, h: f.h },
    ];
    const { x, y, w, h } = f.safe;
    const bottom = y + h;
    const min = p ? UX_MIN.portrait.font : UX_MIN.landscape.font;
    const gap = 8;
    const direct = view.direct && view.direct.length > 0 ? view.direct : null;
    // CSS px（= 畫布短邊 ÷ 390）換成設計單位：畫布 px = css × 短邊/390，設計單位 = 畫布 px ÷ 縮放
    const css = (v: number): number => (v * Math.min(width, height) / 390) / f.scale;
    const closeH = css(44);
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
    const panelBottom = iconY - gap;
    // 橫屏列高 96（原 110）：底部多了示意圖，要讓名單仍至少露出兩列＋「還有 N 位」那行
    const rowH = p ? 74 : 96;
    const pad = 14;
    const rowsNeeded = view.rows.length > 0 ? view.rows.length : 1;
    const contentH = pad * 2 + rowsNeeded * rowH + (rowsNeeded - 1) * gap;
    // 人數多時框撐到最高（不超過標題帶下方），超出的列改成「還有 N 位」
    const maxPanelH = panelBottom - (y + headH + gap);
    const panelH = Math.min(contentH, maxPanelH);
    const panelTop = panelBottom - panelH;
    out.push({ k: 'box', style: 'panel', x: col.x - 14, y: panelTop, w: col.w + 28, h: panelH });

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

    if (direct) {
        // 大按鈕（有示意圖）左右並排；其他入口與關閉並排在最下一列，字 ≥14 CSS px
        const hbw = heroes.length === 2 ? (col.w - between) / 2 : col.w;
        heroes.forEach((d, i) => {
            const x = col.x + i * (hbw + between);
            const fit = (d.icon ?? '').indexOf('life/skill-art/') === 0 ? 'contain' : 'cover';
            out.push({ k: 'image', framed: true, path: d.icon ?? view.bg, bright: 1, fit, action: d.action, x, y: iconY, w: hbw, h: iconH });
            out.push({ k: 'button', name: `BtnRosterHero${i}`, action: d.action, style: 'gold', label: d.label, size: css(18), x, y: btnY, w: hbw, h: btnH });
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
