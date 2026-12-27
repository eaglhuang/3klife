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
