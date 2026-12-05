// @spec-source → 三國季報動態合成與市井奇遇微抉擇狀態機規格書.md (doc_spec_1171)；PROG-2-10751
/**
 * CityEncounterPreview — 市井奇遇選項的白話預告（純邏輯，不依賴 cc）。
 *
 * 選項下方先寫一句「大概會花什麼、會得到什麼」。文字只由選項的 effect 推導，不手寫，
 * 所以資料改了預告會跟著改；只說大方向，不寫數字，也不改任何數值。
 * 目前奇遇效果都是確定結果，沒有機率或隱藏結果；若日後加入，需在此處另寫「可能」。
 * 文字走 i18n（四語系 key 在 assets/resources/i18n/*.json），查不到時退回 zh-TW 預設。
 *
 * Unity 對照：一個把效果資料轉成顯示字串的純函式，UI 只負責把字串放上畫面。
 */
import type { CityEncounterEffect } from './SeasonChronicle';

/** 等同 services().i18n.t：查不到時回傳 key 本身 */
export type CityEncounterPreviewLookup = (key: string, ...args: string[]) => string;

interface PreviewEntry { key: string; fallback: string }

export const CITY_ENCOUNTER_PREVIEW_TEXTS = Object.freeze({
    costs: { key: 'season_chronicle.preview.costs', fallback: '大概會花{0}' },
    gainsOnly: { key: 'season_chronicle.preview.gains_only', fallback: '不花資源，{0}' },
    costsAndGains: { key: 'season_chronicle.preview.costs_and_gains', fallback: '{0}，{1}' },
    none: { key: 'season_chronicle.preview.none', fallback: '沒有花費，也沒有明顯變化' },
    joiner: { key: 'season_chronicle.preview.joiner', fallback: '、' },
    goldName: { key: 'season_chronicle.preview.res.gold', fallback: '黃金' },
    foodName: { key: 'season_chronicle.preview.res.food', fallback: '糧草' },
    woodName: { key: 'season_chronicle.preview.res.wood', fallback: '木材' },
    woodSource: { key: 'season_chronicle.preview.wood_source', fallback: '木材可從打勝仗的戰利品拿到' },
    leadCavalry: { key: 'season_chronicle.preview.gain.lead_cavalry', fallback: '主將騎兵適性會提升' },
    leadStr: { key: 'season_chronicle.preview.gain.lead_str', fallback: '主將武力會增加' },
    maxVitality: { key: 'season_chronicle.preview.gain.max_vitality', fallback: '全軍精力上限會提高' },
    elderLifespan: { key: 'season_chronicle.preview.gain.elder_lifespan', fallback: '老將壽命會延長' },
    fame: { key: 'season_chronicle.preview.gain.fame', fallback: '世家聲望會提升' },
});

function previewText(lookup: CityEncounterPreviewLookup | undefined, entry: PreviewEntry, ...args: string[]): string {
    const localized = lookup ? lookup(entry.key, ...args) : entry.key;
    if (localized !== entry.key) return localized;
    return entry.fallback.replace(/\{(\d+)\}/g, (_match, index: string) => args[Number(index)] ?? '');
}

/**
 * 把一個奇遇選項的效果轉成一句白話：花費的資源名稱（只列有扣的）＋會得到的方向（只列有給的）。
 * 例：{ costGold: 100, leadCavalryGrades: 1 } → 「大概會花黃金，主將騎兵適性會提升」。
 */
export function cityEncounterEffectPreview(effect: CityEncounterEffect, lookup?: CityEncounterPreviewLookup): string {
    const T = CITY_ENCOUNTER_PREVIEW_TEXTS;
    const costNames: string[] = [];
    if ((effect.costGold ?? 0) > 0) costNames.push(previewText(lookup, T.goldName));
    if ((effect.costFood ?? 0) > 0) costNames.push(previewText(lookup, T.foodName));
    if ((effect.costWood ?? 0) > 0) costNames.push(previewText(lookup, T.woodName));

    const gains: string[] = [];
    if ((effect.leadCavalryGrades ?? 0) > 0) gains.push(previewText(lookup, T.leadCavalry));
    if ((effect.leadStr ?? 0) > 0) gains.push(previewText(lookup, T.leadStr));
    if ((effect.maxVitality ?? 0) > 0) gains.push(previewText(lookup, T.maxVitality));
    if ((effect.elderLifespan ?? 0) > 0) gains.push(previewText(lookup, T.elderLifespan));
    if ((effect.fame ?? 0) > 0) gains.push(previewText(lookup, T.fame));

    const joiner = previewText(lookup, T.joiner);
    const costPart = costNames.length > 0 ? previewText(lookup, T.costs, costNames.join(joiner)) : '';
    const gainPart = gains.join(joiner);
    let line: string;
    if (costPart && gainPart) line = previewText(lookup, T.costsAndGains, costPart, gainPart);
    else if (costPart) line = costPart;
    else if (gainPart) line = previewText(lookup, T.gainsOnly, gainPart);
    else return previewText(lookup, T.none);
    // 需要木材的選項：補一句白話來源，只在該選項真的扣木材時出現
    if ((effect.costWood ?? 0) > 0) line += `（${previewText(lookup, T.woodSource)}）`;
    return line;
}
