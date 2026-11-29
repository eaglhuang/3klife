// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §6.1 開蒙禮拜師門、§7 師門門風與數值（PROG-2-10370）
/**
 * ShimenModel — 師門資料模型、門風自動命名與開蒙禮拜師門（純邏輯，不依賴 cc）
 *
 * 11/29 裁決：
 * - 姓氏回歸自家：親生子出生從父姓（玩家可改選母姓），孤兒入家跟家主姓，一輩子不因拜師改姓。
 * - 開蒙禮二選一：正式拜入哪位傳承師門下。
 * - 「世家」統稱改「師門」，依 §7 門風自動命名；名牌顯示「趙小機（張氏武藝會）」。
 * - §7 數值全不動：2,000 / 8,000 / 30,000 門檻、拜入女傳承師門下積分 ×1.2。
 */

export type ShimenStyle = 'martial' | 'classic' | 'strategy' | 'inclusive';

export const SHIMEN_TIER_THRESHOLDS = [2000, 8000, 30000] as const;
export const FEMALE_MENTOR_SCORE_MULTIPLIER = 1.2;

export interface ShimenInfo {
    id: string;
    name: string;
    style: ShimenStyle;
    founderSurname: string;
    founderMentorId: string;
    score: number;
}

export interface ShimenMentorCandidate {
    mentorId: string;
    surname: string;
    isFemale: boolean;
    shimenId: string;
    shimenName: string;
    style: ShimenStyle;
}

export interface ShimenChildState {
    id: string;
    surname: string;
    givenName: string;
    mentorId: string | null;
    shimenId: string | null;
    shimenName: string | null;
}

const SHIMEN_NAME_TEMPLATES: Readonly<Record<ShimenStyle, readonly [string, string]>> = {
    martial: ['{s}氏武藝會', '{s}門演武堂'],
    classic: ['{s}氏才藝會', '{s}門巧藝社'],
    strategy: ['{s}氏奇門會', '{s}門雅集'],
    inclusive: ['{s}氏同門會', '{s}門義氣會'],
};

/** 依傳承師姓氏與 §7 門風自動生成師門名稱。 */
export function generateShimenName(
    founderSurname: string,
    style: ShimenStyle,
    variant: 0 | 1 = 0,
): string {
    const cleanSurname = founderSurname.trim() || '無名';
    const template = SHIMEN_NAME_TEMPLATES[style][variant];
    return template.replace('{s}', cleanSurname);
}

/** 產生名牌顯示字串，例如「趙小機（張氏武藝會）」。 */
export function formatShimenNameplate(fullName: string, shimenName: string | null | undefined): string {
    if (!shimenName) return fullName;
    return `${fullName}（${shimenName}）`;
}

/** 開蒙禮正式拜入傳承師門下（不改姓氏）。 */
export function enrollChildInShimen(
    child: Readonly<ShimenChildState>,
    mentor: Readonly<ShimenMentorCandidate>,
): ShimenChildState {
    return {
        ...child,
        // 姓氏回歸自家，一輩子不因拜師改姓
        surname: child.surname,
        mentorId: mentor.mentorId,
        shimenId: mentor.shimenId,
        shimenName: mentor.shimenName,
    };
}

/** 計算拜師後的師門積分（拜入女傳承師門下 ×1.2）。 */
export function calcShimenScoreGain(baseScore: number, isFemaleMentor: boolean): number {
    if (!Number.isFinite(baseScore) || baseScore <= 0) return 0;
    return isFemaleMentor
        ? Math.round(baseScore * FEMALE_MENTOR_SCORE_MULTIPLIER)
        : Math.round(baseScore);
}
