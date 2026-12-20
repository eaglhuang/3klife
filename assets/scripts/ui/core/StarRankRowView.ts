// @spec-source → 武將人物介面規格書.md (doc_ui_0012)；設計圖 core-ux4 圖 1、2（PROG-2-12415）
/**
 * StarRankRowView — 武將詳情總覽「星階」列要顯示的內容（純邏輯）。
 *
 * 星階看的是同名卡升星；這一列只給看，不放手動升星鈕。「奧義」只指招式，這裡不用。
 */
import { templateCardStarUpProgress } from '../../core/systems/BloodlineFeatStages';
import { isDescendant } from '../../core/systems/ChildMagistrate';

export const STAR_RANK_MAX = 5;

/** 名冊上與星階有關的欄位 */
export interface StarRankSource {
    name: string;
    bloodlineUltimate?: { stageCap?: number };
    starUpCards?: number;
    fatherId?: string;
    motherId?: string;
}

export interface StarRankRowView {
    /** 亮幾顆星（1～5） */
    stars: number;
    /** 星名下方的小字 */
    hint: string;
    /** 點這一列時的說明 */
    detail: string;
}

type Tr = (key: string, zhTW: string, ...args: string[]) => string;

/** 不在名冊、或是靠譜牒印記升星的子嗣，回 null（整列收起來，不顯示假資料） */
export function starRankRowView(general: StarRankSource | undefined, tr: Tr): StarRankRowView | null {
    if (!general || isDescendant(general)) return null;
    const stars = Math.min(STAR_RANK_MAX, Math.max(1, Math.floor(general.bloodlineUltimate?.stageCap ?? 1)));
    const progress = templateCardStarUpProgress(stars, general.starUpCards ?? 0);
    if (!progress) {
        const full = tr('ui.general.star_rank.full', '已滿 5 星');
        return { stars, hint: full, detail: full };
    }
    const left = Math.max(1, progress.need - progress.cards);
    return {
        stars,
        hint: tr('ui.general.star_rank.cards', '同名卡 {0}／{1}', String(progress.cards), String(progress.need)),
        detail: tr('ui.general.star_rank.detail', '再抽到 {0} 張{1}並選「升星」，就升到 {2} 星', String(left), general.name, String(stars + 1)),
    };
}
