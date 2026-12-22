/**
 * AcademyOutingResultView — 外出結果小視窗的畫面內容與版面（純邏輯，不依賴 cc）。
 *
 * - 內容：去處圖示、事件標題與短句、心情／五維／精力變化（圖示加數字）、相遇一行；長說明收進「？」。
 * - 點一下（面板任意處或關閉鈕）關閉；「？」只切換說明，不關閉。
 * - 版面：layoutAcademyOutingResult(寬, 高) 直式（高 >= 寬）上下排、橫式左圖右字；測試保證都在面板內且不重疊。
 * - 本檔不改存檔、不自己判斷何時出現；出現時機由 AcademyPopupWire 的旗標與前後快照決定。
 */
import type { AcademyOutingResultModel } from '../../core/systems/nurture/AcademyOutingResultModel';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from './AcademyFlowView';

const K = 'ui.academy.outingresult.';

/** 暫定繁中後備字（新鍵走 i18n-requests/PROG-2-12602.json） */
export const ACADEMY_OUTING_RESULT_FALLBACK_ZH_TW: Readonly<Record<string, string>> = {
    [`${K}heading`]: '外出',
    [`${K}help`]: '外出會讓心情變好、恢復精力，偶爾還會遇到人或小事件，數字是這次的變化。',
    [`${K}encounter`]: '遇見 {0}　好感 {1}',
    [`${K}close`]: '關閉',
    'ui.academy.summercampview.stat.str': '武',
    'ui.academy.summercampview.stat.lea': '統',
    'ui.academy.summercampview.stat.int': '智',
    'ui.academy.summercampview.stat.pol': '政',
    'ui.academy.summercampview.stat.cha': '魅',
};

export interface AcademyOutingResultChip {
    /** stat／mood／energy */
    readonly kind: 'stat' | 'mood' | 'energy';
    /** 圖示群組鍵：stat 為五維鍵；mood／energy 固定 */
    readonly iconKey: string;
    readonly value: string;
}

export interface AcademyOutingResultViewState extends AcademyFlowViewState {
    readonly iconGroup: 'outing';
    readonly placeIconKey: string;
    readonly chips: readonly AcademyOutingResultChip[];
}

function signed(n: number): string {
    return n > 0 ? `+${n}` : String(n);
}

function textOf(lookup: AcademyFlowTextLookup, key: string, ...args: (string | number)[]): string {
    const localized = lookup(key);
    const template = localized === key ? (ACADEMY_OUTING_RESULT_FALLBACK_ZH_TW[key] ?? key) : localized;
    return template.replace(/\{(\d+)\}/g, (m, i: string) => (args[Number(i)] === undefined ? m : String(args[Number(i)])));
}

/** 畫面內容。helpOpen＝「？」說明是否展開。不修改傳入的資料。 */
export function academyOutingResultView(
    model: Readonly<AcademyOutingResultModel>,
    lookup: AcademyFlowTextLookup,
    helpOpen = false,
): AcademyOutingResultViewState {
    const chips: AcademyOutingResultChip[] = model.statRows.map((r) => ({ kind: 'stat', iconKey: r.stat, value: signed(r.delta) }));
    if (model.moodDelta !== 0) chips.push({ kind: 'mood', iconKey: 'mood', value: signed(model.moodDelta) });
    if (model.energyDelta !== 0) chips.push({ kind: 'energy', iconKey: 'energy', value: signed(model.energyDelta) });
    const enc = model.encounter;
    return {
        iconGroup: 'outing',
        placeIconKey: model.iconKey,
        chips,
        texts: {
            outingResultHeading: textOf(lookup, `${K}heading`),
            outingResultTitle: textOf(lookup, model.titleKey),
            outingResultLine: textOf(lookup, model.lineKey),
            outingResultEncounter: enc ? textOf(lookup, `${K}encounter`, textOf(lookup, enc.titleKey), signed(enc.favorDelta)) : '',
            outingResultHelpBtn: '?',
            outingResultHelp: helpOpen ? textOf(lookup, `${K}help`) : '',
            outingResultCloseLabel: textOf(lookup, `${K}close`),
        },
        actives: { outingResultHelpPanel: helpOpen, outingResultEncounter: enc !== null },
        enabled: { outingResultClose: true, outingResultHelpBtn: true },
    };
}

/** 點一下：關閉。回傳 true。不改存檔。 */
export function confirmAcademyOutingResult(onClose: () => void): boolean {
    onClose();
    return true;
}

/** 「？」：只切換說明，不關閉 */
export function toggleAcademyOutingResultHelp(open: boolean): boolean {
    return !open;
}

export interface OutingResultRect { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

export interface AcademyOutingResultLayout {
    readonly portrait: boolean;
    readonly panel: OutingResultRect;
    readonly icon: OutingResultRect;
    readonly title: OutingResultRect;
    readonly line: OutingResultRect;
    readonly chips: readonly OutingResultRect[];
    readonly encounter: OutingResultRect;
    readonly help: OutingResultRect;
    readonly close: OutingResultRect;
}

const CHIP_W = 72;
const CHIP_H = 40;
const GAP = 12;

/** 版面（座標以螢幕左上為原點，面板置中）。chipCount 最多 7（五維＋心情＋精力），超過截斷。 */
export function layoutAcademyOutingResult(viewW: number, viewH: number, chipCount = 7): AcademyOutingResultLayout {
    const portrait = viewH >= viewW;
    const n = Math.max(0, Math.min(7, Math.floor(chipCount)));
    const pw = portrait ? Math.round(viewW * 0.9) : Math.min(Math.round(viewW * 0.8), 960);
    const ph = portrait ? Math.min(Math.round(viewH * 0.75), 760) : Math.round(viewH * 0.9);
    const px = Math.round((viewW - pw) / 2);
    const py = Math.round((viewH - ph) / 2);
    const inner = { x: px + GAP, y: py + GAP, w: pw - GAP * 2, h: ph - GAP * 2 };
    const iconSize = portrait ? Math.min(120, Math.round(inner.w * 0.25)) : Math.min(160, Math.round(inner.h * 0.4));
    const closeH = 56;
    const helpSize = 44;
    // 內文區：直式在圖示下方整寬；橫式在圖示右側
    const textX = portrait ? inner.x : inner.x + iconSize + GAP;
    const textW = portrait ? inner.w : inner.w - iconSize - GAP;
    const iconRect = portrait
        ? { x: inner.x + Math.round((inner.w - iconSize) / 2), y: inner.y, w: iconSize, h: iconSize }
        : { x: inner.x, y: inner.y, w: iconSize, h: iconSize };
    let y = portrait ? inner.y + iconSize + GAP : inner.y;
    const title = { x: textX, y, w: textW - (portrait ? 0 : helpSize + GAP), h: 40 };
    y += 40 + GAP;
    const line = { x: textX, y, w: textW, h: portrait ? 56 : 48 };
    y += line.h + GAP;
    const perRow = Math.max(1, Math.floor((textW + GAP) / (CHIP_W + GAP)));
    const chipH = portrait ? CHIP_H : 36;
    const chips: OutingResultRect[] = [];
    for (let i = 0; i < n; i++) {
        chips.push({ x: textX + (i % perRow) * (CHIP_W + GAP), y: y + Math.floor(i / perRow) * (chipH + GAP), w: CHIP_W, h: chipH });
    }
    const rows = n === 0 ? 0 : Math.ceil(n / perRow);
    y += rows * (chipH + GAP);
    const encounter = { x: textX, y, w: textW, h: portrait ? 36 : 32 };
    const close = { x: portrait ? inner.x : textX, y: inner.y + inner.h - closeH, w: portrait ? inner.w : textW, h: closeH };
    // 「？」放面板右上角（內縮），不與標題重疊（橫式標題已讓出寬度；直式標題放在圖示下方，不會到右上）
    const help = { x: inner.x + inner.w - helpSize, y: inner.y, w: helpSize, h: helpSize };
    return { portrait, panel: { x: px, y: py, w: pw, h: ph }, icon: iconRect, title, line, chips, encounter, help, close };
}
