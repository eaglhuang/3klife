// @spec-source → 諸侯戰報與城主轉移畫面（開關 WORLD_REPORT_ENABLED，預設關）
/**
 * WorldReportScreen — 諸侯戰報面板的排版（純函式，回傳 UxItem 清單，由 UxPainter 畫）。
 *
 * - 白瓷淡底、細金邊；按鈕是平的淡底金框，不用大色塊圓角鈕。
 * - 先列戰報，再列城主轉移；字級用手機最小字級起跳，直橫都放得下。
 * - 放不下的列不硬擠：最後一行寫「另有 N 則」，不靜默丟掉。
 * - 資料只吃 buildWorldReportView 的結果；沒有任何列時只寫「本季還沒有戰事或換城」。
 */
import { uxFrame, uxLineCount, UX_LINE, UX_MIN, type UxFrame, type UxInsets, type UxItem, type UxTextColor } from '../coreux/UxDraw';
import type { WorldReportView } from '../../core/world/WorldReportModel';

/** 與 UxT 相容的文字函式（key 與 i18n 登記的 key 相同，{0} {1} 為參數） */
export type WorldReportT = (key: string, ...args: (string | number)[]) => string;

const PAPER = { fill: '#f8f5ee', edge: '#c9a24a', line: 2, radius: 0 } as const;
const BUTTON = { fill: '#fbf8f0', edge: '#c9a24a', line: 2, radius: 0, text: '#5a4320' } as const;

interface Row { text: string; color: UxTextColor; bold: boolean; indent: boolean }

export function worldReportRows(view: WorldReportView, t: WorldReportT): Row[] {
    const rows: Row[] = [];
    for (const b of view.battles) {
        rows.push({ text: t('world.report.battle', b.season, b.attackerName, b.defenderName, b.cityName, t(`world.report.result.${b.outcome}`)), color: 'ink', bold: false, indent: false });
        if (b.losses) rows.push({ text: t('world.report.losses', b.losses.attacker, b.losses.defender), color: 'dim', bold: false, indent: true });
    }
    if (view.transfers.length > 0) {
        rows.push({ text: t('world.report.transfer.heading'), color: 'brown', bold: true, indent: false });
        for (const x of view.transfers) rows.push({ text: t('world.report.transfer', x.season, x.cityName, x.fromName, x.toName), color: 'ink', bold: false, indent: true });
    }
    return rows;
}

export function worldReportScreen(
    width: number,
    height: number,
    view: WorldReportView,
    t: WorldReportT,
    insets?: UxInsets,
): { frame: UxFrame; items: UxItem[] } {
    const f = uxFrame(width, height, insets);
    const p = f.portrait;
    const { x, y, w, h } = f.safe;
    const size = p ? UX_MIN.portrait.font + 2 : UX_MIN.landscape.font - 2;
    const titleSize = p ? 18 : 32;
    const pad = p ? 12 : 28;
    const btnH = p ? UX_MIN.portrait.tap : UX_MIN.landscape.tap;
    const btnW = p ? w - pad * 2 : Math.min(w * 0.3, 360);
    const out: UxItem[] = [];

    out.push({ k: 'box', style: 'paper', x, y, w, h, paint: PAPER });
    out.push({ k: 'text', text: t('world.report.title'), size: titleSize, color: 'ink', bold: true, x: x + pad, y: y + 10, w: w - pad * 2 - (p ? 0 : btnW + 16), h: titleSize * UX_LINE });
    out.push({ k: 'button', name: 'BtnWorldReportClose', action: 'close', style: 'row', label: t('world.report.close'), size: p ? 16 : 26, x: p ? x + pad : x + w - pad - btnW, y: p ? y + h - pad - btnH : y + 10, w: btnW, h: btnH, paint: BUTTON });

    const top = y + 10 + titleSize * UX_LINE + 10;
    const bottom = p ? y + h - pad - btnH - 10 : y + h - pad;
    const textW = w - pad * 2;
    const rows = worldReportRows(view, t);
    if (rows.length === 0) {
        out.push({ k: 'text', text: t('world.report.empty'), size, color: 'dim', x: x + pad, y: top, w: textW, h: size * UX_LINE * 2, wrap: true });
        return { frame: f, items: out };
    }
    let cy = top;
    let shown = 0;
    for (const r of rows) {
        const lines = uxLineCount(r.text, size, textW - (r.indent ? pad : 0));
        const rh = lines * size * UX_LINE;
        // 留一行給「另有 N 則」
        const more = rows.length - shown - 1;
        const reserve = more > 0 ? size * UX_LINE : 0;
        if (cy + rh + reserve > bottom) break;
        out.push({ k: 'text', text: r.text, size, color: r.color, bold: r.bold, x: x + pad + (r.indent ? pad : 0), y: cy, w: textW - (r.indent ? pad : 0), h: rh, wrap: true });
        cy += rh;
        shown++;
    }
    if (shown < rows.length) {
        out.push({ k: 'text', text: t('world.report.more', rows.length - shown), size, color: 'dim', x: x + pad, y: cy, w: textW, h: size * UX_LINE });
    }
    return { frame: f, items: out };
}
