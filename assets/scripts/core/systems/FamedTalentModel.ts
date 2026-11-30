// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §17 名將天賦（不遺傳、不佔格、不碰戰場）（PROG-2-10445）
/**
 * FamedTalentModel — 名將天賦資料表與純邏輯（純邏輯，不依賴 cc，不碰戰場）
 *
 * 規則要點：
 * - 不經血統遺傳（canInheritByBlood = false）。
 * - 不佔因子格（occupiesFactorSlot = false）。
 * - 名將本尊與再育體自帶完整名將天賦（ratio = 1.0）。
 * - 子嗣／孤兒僅能於開蒙禮拜師時機率獲得弱化版（ratio = 0.5），且同樣不佔因子格。
 */

export interface FamedTalentDef {
    id: string;
    name: string;
    generalId: string;
    description: string;
    weakenedRatio: number;
    occupiesFactorSlot: false;
    canInheritByBlood: false;
}

export const FAMED_TALENTS: Readonly<Record<string, FamedTalentDef>> = {
    talent_yi_shen_shi_dan: {
        id: 'talent_yi_shen_shi_dan',
        name: '一身是膽',
        generalId: 'zhao_yun',
        description: '臨危不亂，單騎突圍時維持軍心穩定。',
        weakenedRatio: 0.5,
        occupiesFactorSlot: false,
        canInheritByBlood: false,
    },
    talent_wu_sheng: {
        id: 'talent_wu_sheng',
        name: '武聖',
        generalId: 'guan_yu',
        description: '威震華夏，義氣與武藝並重。',
        weakenedRatio: 0.5,
        occupiesFactorSlot: false,
        canInheritByBlood: false,
    },
    talent_wan_ren_di: {
        id: 'talent_wan_ren_di',
        name: '萬人敵',
        generalId: 'zhang_fei',
        description: '聲震長坂，擅長正面壓制敵陣。',
        weakenedRatio: 0.5,
        occupiesFactorSlot: false,
        canInheritByBlood: false,
    },
    talent_shen_suan: {
        id: 'talent_shen_suan',
        name: '神算',
        generalId: 'zhuge_liang',
        description: '運籌帷幄，擅於謀劃與奇策。',
        weakenedRatio: 0.5,
        occupiesFactorSlot: false,
        canInheritByBlood: false,
    },
};

export interface FamedTalentAssignment {
    talentId: string;
    name: string;
    ratio: number;
    occupiesFactorSlot: false;
    source: 'innate' | 'reborn' | 'ritual_mentorship';
}

/** 依武將來源解析名將天賦（不佔格、不經血統遺傳）。 */
export function resolveFamedTalent(params: {
    origin: 'famed_general' | 'reborn' | 'biological' | 'orphan';
    generalId?: string;
    ritualGrantedTalentId?: string | null;
}): FamedTalentAssignment | null {
    if (params.origin === 'famed_general' || params.origin === 'reborn') {
        const def = Object.values(FAMED_TALENTS).find((t) => t.generalId === params.generalId);
        if (!def) return null;
        return {
            talentId: def.id,
            name: def.name,
            ratio: 1.0,
            occupiesFactorSlot: false,
            source: params.origin === 'reborn' ? 'reborn' : 'innate',
        };
    }

    if (params.ritualGrantedTalentId) {
        const def = FAMED_TALENTS[params.ritualGrantedTalentId];
        if (!def) return null;
        return {
            talentId: def.id,
            name: def.name,
            ratio: def.weakenedRatio,
            occupiesFactorSlot: false,
            source: 'ritual_mentorship',
        };
    }

    return null;
}
