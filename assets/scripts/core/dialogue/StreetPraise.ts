// @spec-source → 武將街頭讚嘆台詞規格書（PROG-2-10373）；武將台詞系統（PROG-2-9964）
/**
 * StreetPraise — 路過的武將看到玩家的生活技能作品或高技能（Lv3+）時，說一句讚嘆或吐槽（純邏輯，不依賴 cc）。
 *
 * 規則（全在 data/street-praise-lines.json，程式不寫死）：
 *   - 觸發：有作品詞條，或該技能等級 ≥ minSkillLevel。
 *   - 冷卻：全域 cooldownMs；同一武將 sameGeneralCooldownMs；且不可與上一位說話的武將相同（不連講）。
 *   - 每季上限 seasonCap 次；換季自動歸零。
 *   - 台詞：技能 × 個性 × 性別 一格兩句，稀有以上作品用第二句，其餘用第一句；避開上一句。
 *   - 快取鍵沿用台詞系統的 `|` 串接格式，帶武將、技能、個性、性別、稀有度與作品 id。
 *
 * 呼叫端負責：把 nextState 存回去、把 text 顯示在大廳泡泡。
 */

export type StreetPraiseRarity = 'common' | 'fine' | 'rare' | 'legendary';
export type StreetPraiseGender = 'male' | 'female';

export interface StreetPraiseSkillDef { label: string; category: string }

export interface StreetPraiseData {
    schema: string;
    cooldownMs: number;
    sameGeneralCooldownMs: number;
    seasonCap: number;
    minSkillLevel: number;
    /** 每次觸發事件（作品賣出、技能升階）時路人開口的機率（0～1）。 */
    triggerChance: number;
    rareRarities: StreetPraiseRarity[];
    personalities: string[];
    genders: StreetPraiseGender[];
    skills: Record<string, StreetPraiseSkillDef>;
    /** 每格的台詞 i18n key（四語系在 i18n 主檔），程式不直接放中文 */
    lines: Record<string, [string, string] | string[]>;
}

export interface StreetPraiseInput {
    generalId: string;
    personality: string;
    gender: StreetPraiseGender;
    skillId: string;
    /** 玩家該技能等級（Lv3+ 才會因技能本身觸發） */
    skillLevel?: number;
    /** 玩家的作品詞條（有作品就一定有理由讚嘆） */
    work?: { workId: string; rarity: StreetPraiseRarity };
}

export interface StreetPraiseState {
    season: number;
    seasonCount: number;
    lastShownMs: number;
    lastSpeakerId: string | null;
    lastByGeneral: Record<string, number>;
    lastLine: string | null;
}

export type StreetPraiseReason = 'not_eligible' | 'unknown_skill' | 'no_line' | 'global_cooldown' | 'general_cooldown' | 'same_as_last_speaker' | 'season_cap';

export type StreetPraiseDecision =
    | { ok: true; textKey: string; cacheKey: string; lineVariant: 0 | 1; nextState: StreetPraiseState }
    | { ok: false; reason: StreetPraiseReason };

export function createStreetPraiseState(season = 0): StreetPraiseState {
    return { season, seasonCount: 0, lastShownMs: -Infinity, lastSpeakerId: null, lastByGeneral: {}, lastLine: null };
}

/** 是否符合觸發條件（作品或 Lv3+ 高技能）。 */
export function isStreetPraiseEligible(input: Pick<StreetPraiseInput, 'skillLevel' | 'work'>, data: Pick<StreetPraiseData, 'minSkillLevel'>): boolean {
    if (input.work) return true;
    return typeof input.skillLevel === 'number' && input.skillLevel >= data.minSkillLevel;
}

export function streetPraiseLineKey(skillId: string, personality: string, gender: string): string {
    return `${skillId}|${personality}|${gender}`;
}

/** 決定這次要不要講、講哪一句。純函式：不改傳入的 state。 */
export function decideStreetPraise(
    input: StreetPraiseInput,
    state: StreetPraiseState,
    data: StreetPraiseData,
    season: number,
    nowMs: number,
): StreetPraiseDecision {
    if (!isStreetPraiseEligible(input, data)) return { ok: false, reason: 'not_eligible' };
    if (!data.skills[input.skillId]) return { ok: false, reason: 'unknown_skill' };

    const cur = state.season === season ? state : { ...state, season, seasonCount: 0 };
    if (cur.seasonCount >= data.seasonCap) return { ok: false, reason: 'season_cap' };
    if (nowMs - cur.lastShownMs < data.cooldownMs) return { ok: false, reason: 'global_cooldown' };
    if (cur.lastSpeakerId !== null && cur.lastSpeakerId === input.generalId) return { ok: false, reason: 'same_as_last_speaker' };
    const lastOfGeneral = cur.lastByGeneral[input.generalId];
    if (lastOfGeneral !== undefined && nowMs - lastOfGeneral < data.sameGeneralCooldownMs) return { ok: false, reason: 'general_cooldown' };

    const pair = data.lines[streetPraiseLineKey(input.skillId, input.personality, input.gender)];
    if (!pair || pair.length === 0) return { ok: false, reason: 'no_line' };

    const rare = !!input.work && data.rareRarities.includes(input.work.rarity);
    const preferred: 0 | 1 = rare && pair.length > 1 ? 1 : 0;
    // 避開上一句：若這格有第二句且剛好與上一句重複，換另一句
    let variant: 0 | 1 = preferred;
    let textKey = pair[variant];
    if (textKey === cur.lastLine && pair.length > 1) {
        variant = (preferred === 0 ? 1 : 0) as 0 | 1;
        textKey = pair[variant];
    }

    const rarity = input.work ? input.work.rarity : 'common';
    const cacheKey = [
        'street_praise', input.generalId, input.skillId, input.personality, input.gender,
        rarity, input.work ? input.work.workId : '', String(variant),
    ].join('|');

    return {
        ok: true,
        textKey,
        cacheKey,
        lineVariant: variant,
        nextState: {
            season,
            seasonCount: cur.seasonCount + 1,
            lastShownMs: nowMs,
            lastSpeakerId: input.generalId,
            lastByGeneral: { ...cur.lastByGeneral, [input.generalId]: nowMs },
            lastLine: textKey,
        },
    };
}

/** 台詞系統擴充欄位：請求的 context 帶上技能與作品稀有度，給中台／快取分桶用。 */
export function streetPraiseContextFields(input: StreetPraiseInput): { lifeSkills: string[]; workRarity: StreetPraiseRarity | null } {
    return { lifeSkills: [input.skillId], workRarity: input.work ? input.work.rarity : null };
}
