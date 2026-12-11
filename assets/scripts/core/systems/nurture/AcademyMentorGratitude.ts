// @spec-source → 學府與傳承情境定義表.md（學府教官師恩小節，12/09 使用者裁定）；PROG-2-11462
/**
 * AcademyMentorGratitude — 學府教官結業師恩（純邏輯，不依賴 cc，本檔尚未接線）。
 *
 * 結業時把各教官的羈絆值換算成「師恩」等級與道場傳承加成：
 * - 每位教官最多各一筆；羈絆未達 eligibleBondMin 的不計點數，但仍保留一筆紀錄。
 * - 每位教官計入點數 = min(羈絆, perMentorBondCap)；總點數落在哪個 levels 門檻，就是哪一級。
 * - 傳承加成 = 該級 bonusPct，再以 bonusCapPct 封頂。
 * - 結果是可 JSON 序列化的平坦物件，預計存進學府快照 AcademyStateSnapshot.mentorGratitude（尚未接線）。
 * - 數值全在 assets/resources/data/academy-mentor-gratitude.json，程式不寫死。
 *
 * Unity 對照：像一個只讀 ScriptableObject 的純計算器，輸入一張羈絆表，輸出一份可存檔的結算結果。
 */
import rawConfig from '../../../../resources/data/academy-mentor-gratitude.json';

export interface AcademyMentorGratitudeLevelRule {
    /** 師恩等級（1 起算；0 為尚未結下師恩） */
    level: number;
    /** 計入點數總和達到此值即為此級 */
    minPoints: number;
    /** 此級對應的傳承加成（百分比整數，尚未套上限） */
    bonusPct: number;
}

export interface AcademyMentorGratitudeConfig {
    schemaVersion: number;
    /** 教官羈絆達此值才計入點數 */
    eligibleBondMin: number;
    /** 每位教官最多計入的羈絆點數 */
    perMentorBondCap: number;
    levels: readonly AcademyMentorGratitudeLevelRule[];
    /** 傳承加成上限（百分比整數） */
    bonusCapPct: number;
}

export interface AcademyMentorGratitudeEntry {
    mentorId: string;
    /** 清理後的羈絆值（0～100 整數） */
    bond: number;
    /** 實際計入總點數的值；未達 eligibleBondMin 為 0 */
    counted: number;
}

export interface AcademyMentorGratitudeState {
    /** 師恩等級；0 表示尚未結下師恩 */
    level: number;
    /** 各教官計入點數總和 */
    totalPoints: number;
    /** 套上限後的傳承加成（百分比整數） */
    bonusPct: number;
    /** 每位教官一筆，依 mentorId 排序 */
    entries: AcademyMentorGratitudeEntry[];
}

export const ACADEMY_MENTOR_GRATITUDE_CONFIG = rawConfig as AcademyMentorGratitudeConfig;

export const BOND_HARD_MAX = 100;

/** 清理羈絆值：非數字、NaN、無限大視為 0；小數無條件捨去；落在 0～100 之間 */
function cleanBond(value: unknown): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
    return Math.max(0, Math.min(BOND_HARD_MAX, Math.floor(value)));
}

/** 由各教官羈絆（mentorId → 羈絆）算師恩。輸入物件不會被改動；同輸入必同輸出。 */
export function computeMentorGratitude(
    bonds: Readonly<Record<string, number>>,
    config: AcademyMentorGratitudeConfig = ACADEMY_MENTOR_GRATITUDE_CONFIG,
): AcademyMentorGratitudeState {
    const ids = Object.keys(bonds).sort();
    const entries: AcademyMentorGratitudeEntry[] = ids.map((mentorId) => {
        const bond = cleanBond(bonds[mentorId]);
        const eligible = bond >= config.eligibleBondMin;
        const counted = eligible ? Math.min(bond, config.perMentorBondCap) : 0;
        return { mentorId, bond, counted };
    });
    const totalPoints = entries.reduce((sum, e) => sum + e.counted, 0);

    let matched: AcademyMentorGratitudeLevelRule | null = null;
    for (const rule of config.levels) {
        if (totalPoints >= rule.minPoints && (!matched || rule.level > matched.level)) matched = rule;
    }
    const level = matched ? matched.level : 0;
    const bonusPct = matched ? Math.min(config.bonusCapPct, matched.bonusPct) : 0;
    return { level, totalPoints, bonusPct, entries };
}

/**
 * 從存檔欄位還原師恩（舊快照缺欄位或格式壞掉回傳 null，不拋錯）。
 * 只接受平坦結構；還原後仍會把等級與加成夾在設定範圍內。
 */
export function readMentorGratitude(raw: unknown): AcademyMentorGratitudeState | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.entries)) return null;
    const entries: AcademyMentorGratitudeEntry[] = [];
    for (const item of r.entries) {
        if (!item || typeof item !== 'object') return null;
        const e = item as Record<string, unknown>;
        if (typeof e.mentorId !== 'string') return null;
        entries.push({ mentorId: e.mentorId, bond: cleanBond(e.bond), counted: cleanBond(e.counted) });
    }
    const config = ACADEMY_MENTOR_GRATITUDE_CONFIG;
    const rawBonus = typeof r.bonusPct === 'number' && Number.isFinite(r.bonusPct)
        ? Math.max(0, Math.min(config.bonusCapPct, Math.floor(r.bonusPct)))
        : 0;
    const totalPoints = typeof r.totalPoints === 'number' && Number.isFinite(r.totalPoints)
        ? Math.max(0, Math.floor(r.totalPoints))
        : 0;
    const maxLevel = config.levels.reduce((m, rule) => Math.max(m, rule.level), 0);
    const level = typeof r.level === 'number' && Number.isFinite(r.level)
        ? Math.max(0, Math.min(maxLevel, Math.floor(r.level)))
        : 0;
    // 加成不得高於該等級在設定裡的加成（被改過的存檔不能 0 級卻帶加成）
    const levelRule = config.levels.find((rule) => rule.level === level);
    const levelBonus = levelRule ? Math.min(config.bonusCapPct, levelRule.bonusPct) : 0;
    const bonusPct = Math.min(rawBonus, levelBonus);
    return { level, totalPoints, bonusPct, entries };
}
