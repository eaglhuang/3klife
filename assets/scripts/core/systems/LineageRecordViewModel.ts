// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §10 傳承評級、§12.1 人物頁「命・傳承」、§12.2 包裝、§12.3 三階迷霧（PROG-2-10455）
/**
 * LineageRecordViewModel — 人物頁「命・傳承」區塊的資料層 ViewModel（純邏輯，不依賴 cc，不碰 UI 節點）
 *
 * 輸入為傳承相關的純資料，輸出為人物頁可直接顯示的結構。
 * 所有文字只輸出 i18n key 與參數（LineageText），由 UI 端以四語系字典翻譯，本檔不寫死任何顯示字串。
 */

import { evaluateLineageRating, type LineageRatingTier } from './LineageRatingAndRebornModel';
import type { CompatSymbol } from './LineageCompatAndArtModel';
import type { ShimenStyle } from './ShimenModel';

/** 顯示文字：i18n key 加上參數。 */
export interface LineageText {
    key: string;
    params?: Readonly<Record<string, string | number>>;
}

export interface LineageMentorInput {
    name: string;
    shimenName: string | null;
}

export interface LineageFactorInput {
    id: string;
    name: string;
    /** 因子星數（1～5，內部數值）。 */
    stars: number;
}

export interface LineageRecordInput {
    /** 是否已完成開蒙禮（儀式前顯示「待傳承」）。 */
    ritualDone: boolean;
    /** 基礎資質分數（儀式前顯示）。 */
    basePotential: number;
    /** 師門；未拜入為 null。 */
    shimen: { name: string; style: ShimenStyle } | null;
    /** 兩位傳承師；尚未選定為 null。 */
    mentors: readonly [LineageMentorInput, LineageMentorInput] | null;
    /** 相性符號；尚無傳承師為 null。 */
    compat: CompatSymbol | null;
    factors: readonly LineageFactorInput[];
    /** 名將天賦名稱；無為 null。 */
    famedTalentName: string | null;
    /** 家學奧義名稱；無為 null。 */
    familyArtName: string | null;
    /** 再育世數（再育體）；一般人物為 null。 */
    incarnation: number | null;
    /** 三階迷霧階數（1 初階、2 中階、3 完整），缺值視為 1。 */
    uiFogTier?: 1 | 2 | 3;
}

export type LineagePageState = 'pending' | 'ready';

export interface LineageFactorRow {
    id: string;
    name: string;
    /** 相人語彙 key（lineage.star.1～5）。 */
    praise: LineageText;
    /** 星數文字；迷霧階 1 時為 null。 */
    starsText: LineageText | null;
}

export interface LineageRecordViewModel {
    pageState: LineagePageState;
    title: LineageText;
    rating: {
        /** 儀式後為 S／A／B／C；儀式前為 null。 */
        tier: LineageRatingTier | null;
        score: number;
        text: LineageText;
    };
    shimen: {
        name: LineageText;
        style: LineageText | null;
    };
    mentors: LineageText;
    compat: LineageText;
    factors: readonly LineageFactorRow[];
    familyArt: LineageText;
    famedTalent: LineageText;
    rebirth: LineageText;
    /** 尚未傳承時顯示「拜師」入口；已傳承為 null。 */
    enrollAction: LineageText | null;
}

const STYLE_KEYS: Readonly<Record<ShimenStyle, string>> = {
    martial: 'lineage.shimen.style.martial',
    classic: 'lineage.shimen.style.classic',
    strategy: 'lineage.shimen.style.strategy',
    inclusive: 'lineage.shimen.style.inclusive',
};

function clampStars(stars: number): number {
    if (!Number.isFinite(stars)) return 1;
    return Math.min(5, Math.max(1, Math.floor(stars)));
}

/** 由輸入資料組出人物頁「命・傳承」區塊的顯示結構。 */
export function buildLineageRecordViewModel(input: Readonly<LineageRecordInput>): LineageRecordViewModel {
    const fogTier = input.uiFogTier ?? 1;
    const ready = input.ritualDone;

    const factorStarSum = input.factors.reduce((sum, f) => sum + clampStars(f.stars), 0);
    const evaluated = evaluateLineageRating({
        factorStarSum,
        hasFamedTalent: input.famedTalentName !== null,
        hasFamilyArt: input.familyArtName !== null,
    });
    const potentialScore = Math.max(0, Math.floor(input.basePotential));

    const rating: LineageRecordViewModel['rating'] = ready
        ? {
              tier: evaluated.tier,
              score: evaluated.score,
              text: { key: 'lineage.rating.tier', params: { tier: evaluated.tier, score: evaluated.score } },
          }
        : {
              tier: null,
              score: potentialScore,
              text: { key: 'lineage.rating.pending', params: { score: potentialScore } },
          };

    const shimen = input.shimen
        ? {
              name: { key: 'lineage.shimen.name', params: { name: input.shimen.name } },
              style: { key: STYLE_KEYS[input.shimen.style] },
          }
        : { name: { key: 'lineage.shimen.none' }, style: null };

    const mentors: LineageText = input.mentors
        ? { key: 'lineage.mentor.pair', params: { a: input.mentors[0].name, b: input.mentors[1].name } }
        : { key: 'lineage.mentor.none' };

    const compat: LineageText = input.compat
        ? { key: 'lineage.compat.label', params: { symbol: input.compat } }
        : { key: 'lineage.compat.none' };

    const factors: LineageFactorRow[] = input.factors.map((f) => {
        const stars = clampStars(f.stars);
        return {
            id: f.id,
            name: f.name,
            praise: { key: `lineage.star.${stars}` },
            starsText: fogTier >= 2 ? { key: 'lineage.factor.stars', params: { n: stars } } : null,
        };
    });

    const familyArt: LineageText = input.familyArtName
        ? { key: 'lineage.familyArt.name', params: { name: input.familyArtName } }
        : { key: 'lineage.familyArt.none' };

    const famedTalent: LineageText = input.famedTalentName
        ? { key: 'lineage.famedTalent.name', params: { name: input.famedTalentName } }
        : { key: 'lineage.famedTalent.none' };

    const rebirth: LineageText =
        input.incarnation !== null && input.incarnation !== undefined
            ? { key: 'lineage.rebirth.body', params: { n: input.incarnation } }
            : { key: 'lineage.rebirth.none' };

    return {
        pageState: ready ? 'ready' : 'pending',
        title: { key: 'lineage.page.title' },
        rating,
        shimen,
        mentors,
        compat,
        factors,
        familyArt,
        famedTalent,
        rebirth,
        enrollAction: ready ? null : { key: 'lineage.action.enroll' },
    };
}
