// @spec-source → 放走俘虜頓悟改成先問再扣（PROG-2-12450）
/** EpiphanyCardText — 頓悟小卡的繁中備援文字；翻譯申請檔 i18n-requests/PROG-2-12450-epiphany.json、epiphany-win-line-1226f.json 與這張表同值。 */
import { uxText, type UxLookup, type UxT } from './UxText';

export const EPIPHANY_CARD_TEXT = Object.freeze({
    'ui.epiphany.title': '花 {0} 黃金學這招？',
    'ui.epiphany.line1': '放走俘虜，你有了新領悟。',
    'ui.epiphany.line1_win': '打贏這一仗，你有了新領悟。',
    'ui.epiphany.line2': '按「學」才會花錢，現在有 {0} 黃金。',
    'ui.epiphany.no': '先不要',
    'ui.epiphany.yes': '學',
    'ui.epiphany.none': '這次沒有新領悟，沒有扣錢',
} as const);

export type EpiphanyCardTextKey = keyof typeof EPIPHANY_CARD_TEXT;
export type EpiphanyCardT = UxT<EpiphanyCardTextKey>;
export function epiphanyCardText(lookup?: UxLookup): EpiphanyCardT { return uxText(EPIPHANY_CARD_TEXT, lookup); }
