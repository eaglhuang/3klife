/**
 * WorkSkills — 打工特技（只用於生活圈與經營，不進戰場）。
 * 解鎖＝對應生活技能到 Lv2，由現有等級推算、不存檔。這裡只放接得到實際計算的招；沒接的不列。
 */
import workData from '../../../../resources/data/life-general-work.json';
import type { SeasonWorkLine } from './GeneralShift';

export const WORK_SKILL_LEVEL = 2;

export type WorkSkillId = 'good_steel' | 'signature_dish' | 'rapt_audience' | 'steady_ferry' | 'abacus' | 'renew' | 'harvest';

export const WORK_SKILLS: Readonly<Record<WorkSkillId, { skillId: string; name: string; effect: string }>> = {
    good_steel: { skillId: 'smithing', name: '好鋼', effect: '打鐵工錢多 4 金' },
    signature_dish: { skillId: 'cooking_brew', name: '拿手菜', effect: '多帶一份軍糧佳餚回庫房' },
    rapt_audience: { skillId: 'storytelling', name: '一呼百應', effect: '茶館同店工錢多 2 金' },
    steady_ferry: { skillId: 'ferrying', name: '穩渡', effect: '渡口打工不會搞砸' },
    abacus: { skillId: 'trading', name: '會打算盤', effect: '雜貨鋪工錢多 4 金' },
    renew: { skillId: 'weaving', name: '巧手翻新', effect: '布類作品送人好感更高' },
    harvest: { skillId: 'farming', name: '豐年手', effect: '府庫糧多 5' },
};

/** 固定加成數值 */
export const WORK_SKILL_WAGE_BONUS = 4;
export const WORK_SKILL_TEAHOUSE_BONUS = 2;
export const WORK_SKILL_GRAIN_BONUS = 5;
const DISH_PERCENT = 25;
const RENEW_GIFT_BONUS = 2;
const TEAHOUSE = 'mkt_teahouse';

export function hasWorkSkill(id: WorkSkillId, levelOf: (skillId: string) => number): boolean {
    return levelOf(WORK_SKILLS[id].skillId) >= WORK_SKILL_LEVEL;
}

/** 這一季有沒有多帶一份菜：由武將與季數決定（FNV-1a），可重現 */
export function dishLuck(generalId: string, season: number): boolean {
    let h = 2166136261;
    const text = `dish|${season}|${generalId}`;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
    return h % 100 < DISH_PERCENT;
}

/** 作品的紡織製作者到 Lv2（用製作當時的等級）時，送禮多加的好感 */
export function renewGiftBonus(makers: readonly { generalId: string; skillId: string; lv: number }[]): number {
    return makers.some((m) => m.skillId === WORK_SKILLS.renew.skillId && m.lv >= WORK_SKILL_LEVEL) ? RENEW_GIFT_BONUS : 0;
}

/** 影響別人的招：有人一呼百應（在茶館上工），這季在茶館上工的人都多拿 */
export function applyTeamWorkSkills(lines: readonly SeasonWorkLine[]): SeasonWorkLine[] {
    const file = workData as unknown as {
        jobs: Record<string, { sceneId: string }>;
        assignments: Record<string, readonly string[]>;
        privateHobby: { lords: readonly string[] };
    };
    const atTeahouse = (l: SeasonWorkLine): boolean => {
        if (l.note === 'away' || l.note === 'campus') return false;
        const a = file.assignments[l.generalId];
        const side = a && !file.privateHobby.lords.includes(l.generalId) ? a[2] : null;
        return [l.jobId, side].some((job) => !!job && file.jobs[job]?.sceneId === TEAHOUSE);
    };
    if (!lines.some((l) => l.skills?.includes('rapt_audience'))) return [...lines];
    return lines.map((l) => (atTeahouse(l) ? { ...l, gold: l.gold + WORK_SKILL_TEAHOUSE_BONUS } : l));
}
