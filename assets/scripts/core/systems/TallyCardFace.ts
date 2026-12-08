// @spec-source → 虎符卡面UI佈局與部隊卡圖備援渲染規格書.md（doc_spec_0355）；PROG-2-2041
/**
 * TallyCardFace — 虎符卡面四欄資訊與卡圖備援鏈（純邏輯，不依賴 cc）
 *
 * - §1 卡面 287×142；四欄：投入兵力（實際扣兵值，虎符照品階，走 SortieDeploy.getFieldDeployTroopCost）、糧耗（實際扣糧，斛）、星級共鳴倍率、全場限調 1 隊。
 * - §2 卡圖：troops_{campId} → 通用 troops → 純色底板金屬框；缺圖只記警告，不拋例外。
 * 存在性由呼叫端注入（UI 層用 resources 快取），本檔不碰引擎。
 */

import { getFieldDeployFoodCost, getFieldDeployTroopCost } from './SortieDeploy';

export const TALLY_CARD_WIDTH = 287;
export const TALLY_CARD_HEIGHT = 142;
export const TALLY_CARD_FIELD_LIMIT = 1;
export const TALLY_CARD_ART_DIR = 'ui/tiger-tally/card-art/';
export const TALLY_CARD_ART_FALLBACK = `${TALLY_CARD_ART_DIR}troops`;
/** 每升一星 +25%（1 星 0%、3 星 50%、5 星 100%） */
export const TALLY_RESONANCE_PER_STAR = 25;

export type TallyCardArtSource = 'specific' | 'fallback' | 'solid';

export interface TallyCardArtResolution {
    source: TallyCardArtSource;
    /** solid 時為 null：改畫純色底板搭配金屬邊框 */
    path: string | null;
    warning: string | null;
}

export function tallyCardArtPathOf(campId: string): string {
    return `${TALLY_CARD_ART_DIR}troops_${campId.trim().toLowerCase()}`;
}

export function resolveTallyCardArt(campId: string, exists: (path: string) => boolean): TallyCardArtResolution {
    const specific = tallyCardArtPathOf(campId);
    if (campId.trim() && exists(specific)) return { source: 'specific', path: specific, warning: null };
    if (exists(TALLY_CARD_ART_FALLBACK)) {
        return { source: 'fallback', path: TALLY_CARD_ART_FALLBACK, warning: `[TallyCardArt] Missing art for ${campId}, fallback to default.` };
    }
    return { source: 'solid', path: null, warning: `[TallyCardArt] Missing art for ${campId} and default troops; render solid plate.` };
}

export function tallyResonancePercent(star: number): number {
    const s = Math.max(1, Math.min(5, Math.floor(star)));
    return (s - 1) * TALLY_RESONANCE_PER_STAR;
}

export interface TallyCardFaceInput {
    campId: string;
    campName: string;
    /** 戰場兵種代號，糧耗依兵種 */
    troopType: string;
    /** 虎符品階：投入兵力照品階扣；不給則是不帶虎符的普通兵（依兵種表） */
    tier?: string;
    /** 以民兵出陣時扣民兵值 */
    militia?: boolean;
    star: number;
    tacticName: string;
}

export interface TallyCardFace {
    campName: string;
    star: number;
    troopLabel: string;
    grainLabel: string;
    resonanceLabel: string;
    limitLabel: string;
    tacticName: string;
}

/** 投入兵力字樣；沒有兵種代號時顯示「—」，不自創數值 */
export function tallyTroopLabelOf(troopType: string, militia = false, tier?: string): string {
    return `投入兵力 ${troopType ? getFieldDeployTroopCost(troopType, militia, tier).toLocaleString('en-US') : '—'}`;
}

export function buildTallyCardFace(input: TallyCardFaceInput): TallyCardFace {
    const star = Math.max(1, Math.min(5, Math.floor(input.star)));
    return {
        campName: input.campName,
        star,
        troopLabel: tallyTroopLabelOf(input.troopType, input.militia, input.tier),
        grainLabel: `糧耗 ${input.troopType ? getFieldDeployFoodCost(input.troopType, input.militia) : '—'} 斛/次`,
        resonanceLabel: `共鳴倍率 +${tallyResonancePercent(star)}%`,
        limitLabel: `全場限調遣 ${TALLY_CARD_FIELD_LIMIT} 隊`,
        tacticName: input.tacticName,
    };
}

/** §4-3 卡面設定檢查：回傳缺欄位的營別 id */
export function findIncompleteTallyCardConfigs(configs: readonly Partial<TallyCardFaceInput>[]): string[] {
    return configs
        .filter((c) => !c.campId || !c.campName || typeof c.star !== 'number' || !c.troopType)
        .map((c) => c.campId ?? '(unknown)');
}
