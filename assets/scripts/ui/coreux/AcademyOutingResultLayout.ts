// @spec-source → 學府外出結果小視窗（12/22 總PM 派工；圖示加數字為主，長文收進「？」）
/**
 * AcademyOutingResultLayout — 修業頁（coreux）上的外出結果小視窗：文字組裝與畫面清單（純 TS，不依賴 cc）。
 *
 * - 由 AcademySessionLayout 在整頁最上層畫（比課程卡、打斷事件、季事件面板都高），所以先外出結果、點關閉後才看得到下一個。
 * - 內容：去處圖示、事件標題與短句、五維／心情／精力變化（圖示加數字）、相遇一行；長說明收進「？」。
 * - 按鈕動作：outinghelp＝切換說明（不關閉）、outingresult＝關閉。
 * - 出現時機（只一次）由 AcademyOutingResultModel 的前後快照比對決定；本檔只排版。
 */
import type { AcademyOutingResultModel } from '../../core/systems/nurture/AcademyOutingResultModel';
import { uxFitText, type UxFrame, type UxItem } from './UxDraw';
import type { SessionOutingChip, SessionOutingResult } from './AcademySessionPageModel';

const K = 'ui.academy.outingresult.';

/** 暫定繁中後備字（新鍵走 i18n-requests/PROG-2-12602.json） */
export const ACADEMY_OUTING_RESULT_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}heading`]: '外出',
    [`${K}help`]: '外出會讓心情變好、恢復精力，偶爾還會遇到人或小事件，數字是這次的變化。',
    [`${K}encounter`]: '遇見 {0}　好感 {1}',
    [`${K}close`]: '關閉',
    [`${K}mood`]: '心情',
    [`${K}energy`]: '精力',
};

export type OutingResultLookup = (key: string) => string | undefined;

function signed(n: number): string {
    return n > 0 ? `+${n}` : String(n);
}

function textOf(lookup: OutingResultLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized !== undefined && localized !== key ? localized : (ACADEMY_OUTING_RESULT_FALLBACK_ZH_TW[key] ?? key);
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
}

/** 事件標題與短句：語系有就用；沒有時事件鍵本身就不是好字，改畫空字串由版面略過 */
function eventText(lookup: OutingResultLookup, key: string): string {
    const v = lookup(key);
    return v !== undefined && v !== key ? v : '';
}

/** 把結果資料組成畫面要的字。helpOpen＝「？」說明是否展開。不修改傳入的資料。 */
export function academyOutingResultSessionView(
    model: Readonly<AcademyOutingResultModel>,
    lookup: OutingResultLookup,
    helpOpen: boolean,
): SessionOutingResult {
    const chips: SessionOutingChip[] = model.statRows.map((r) => ({ group: 'stat', key: r.stat, text: signed(r.delta) }));
    if (model.moodDelta !== 0) chips.push({ group: 'text', key: 'mood', text: `${textOf(lookup, `${K}mood`)}${signed(model.moodDelta)}` });
    if (model.energyDelta !== 0) chips.push({ group: 'text', key: 'energy', text: `${textOf(lookup, `${K}energy`)}${signed(model.energyDelta)}` });
    const enc = model.encounter;
    return {
        heading: textOf(lookup, `${K}heading`),
        title: eventText(lookup, model.titleKey),
        line: eventText(lookup, model.lineKey),
        placeIconKey: model.iconKey,
        chips,
        encounter: enc ? textOf(lookup, `${K}encounter`, eventText(lookup, enc.titleKey), signed(enc.favorDelta)) : '',
        helpOpen,
        helpBody: textOf(lookup, `${K}help`),
        closeLabel: textOf(lookup, `${K}close`),
    };
}

/** 畫面清單：整頁暗幕、置中面板、各列由上而下排；直式／橫式各一套字級 */
export function outingResultOverlay(f: UxFrame, r: SessionOutingResult, out: UxItem[]): void {
    const { x: sx, y: sy, w: sw, h: sh } = f.safe;
    const p = f.portrait;
    const gap = p ? 8 : 14;
    const pad = p ? 14 : 36;
    const headH = p ? 44 : 96;
    const iconS = p ? 64 : 140;
    const chipH = p ? 34 : 68;
    const encH = r.encounter ? (p ? 26 : 50) : 0;
    const closeH = p ? 44 : 92;
    const cols = p ? 4 : 7;
    const rows = Math.max(1, Math.ceil(r.chips.length / cols));
    const bodyH = p ? 92 : 190;

    const panelW = p ? Math.min(sw - 24, 440) : Math.min(sw - 80, 1100);
    const contentH = headH + gap + bodyH + gap + rows * chipH + (r.encounter ? gap + encH : 0) + gap + closeH;
    const panelH = Math.min(sh - (p ? 16 : 24), contentH + pad * 2);
    const px = sx + (sw - panelW) / 2;
    const py = sy + (sh - panelH) / 2;
    const ix = px + pad;
    const iw = panelW - pad * 2;

    out.push({ k: 'box', style: 'panel', x: sx, y: sy, w: sw, h: sh });
    out.push({ k: 'box', style: 'paper', x: px, y: py, w: panelW, h: panelH });

    // 標題列：外出＋「？」
    let y = py + pad;
    out.push({ k: 'text', text: r.heading, size: p ? 18 : 40, color: 'ink', bold: true, valign: 'middle', x: ix, y, w: iw - headH - gap, h: headH });
    out.push({ k: 'button', name: 'OutingResultHelp', action: 'outinghelp', style: 'row', label: '?', size: p ? 20 : 44, x: ix + iw - headH, y, w: headH, h: headH });
    y += headH + gap;

    const closeY = py + panelH - pad - closeH;
    if (r.helpOpen) {
        const hh = closeY - gap - y;
        const fit = uxFitText(r.helpBody, iw, hh, p ? 15 : 30, p ? 11 : 20);
        out.push({ k: 'text', text: r.helpBody, size: fit.size, color: 'brown', wrap: true, valign: 'top', x: ix, y, w: iw, h: hh });
    } else {
        out.push({ k: 'icon', group: 'outing', key: r.placeIconKey, x: ix, y, w: iconS, h: iconS });
        const tx = ix + iconS + gap;
        const tw = iw - iconS - gap;
        const titleH = p ? 28 : 56;
        const titleSize = uxFitText(r.title, tw, titleH, p ? 17 : 36, p ? 12 : 22).size;
        if (r.title) out.push({ k: 'text', text: r.title, size: titleSize, color: 'ink', bold: true, valign: 'middle', x: tx, y, w: tw, h: titleH });
        const lineY = y + titleH + 2;
        const lineH = bodyH - titleH - 2;
        if (r.line) {
            const fit = uxFitText(r.line, tw, lineH, p ? 14 : 28, p ? 11 : 20);
            out.push({ k: 'text', text: r.line, size: fit.size, color: 'brown', wrap: true, valign: 'top', x: tx, y: lineY, w: tw, h: lineH });
        }
        y += bodyH + gap;
        const cw = iw / cols;
        const isz = chipH - 4;
        r.chips.forEach((c, i) => {
            const cx = ix + (i % cols) * cw;
            const cy = y + Math.floor(i / cols) * chipH;
            if (c.group === 'text') {
                out.push({ k: 'text', text: c.text, size: p ? 14 : 30, color: 'ink', bold: true, valign: 'middle', x: cx, y: cy, w: cw - 4, h: chipH });
                return;
            }
            out.push({ k: 'icon', group: 'stat', key: c.key, x: cx, y: cy + 2, w: isz, h: isz });
            out.push({ k: 'text', text: c.text, size: p ? 16 : 34, color: 'ink', bold: true, valign: 'middle', x: cx + isz + 4, y: cy, w: cw - isz - 8, h: chipH });
        });
        y += rows * chipH;
        if (r.encounter) {
            y += gap;
            const fit = uxFitText(r.encounter, iw, encH, p ? 14 : 28, p ? 11 : 20);
            out.push({ k: 'text', text: r.encounter, size: fit.size, color: 'brown', valign: 'middle', x: ix, y, w: iw, h: encH });
        }
    }
    out.push({ k: 'button', name: 'OutingResultClose', action: 'outingresult', style: 'gold', label: r.closeLabel, size: p ? 17 : 34, x: ix, y: closeY, w: iw, h: closeH });
}
