// @spec-source → 生活技能傳承私塾實作拆卡清單_包17 P17-05；Q版生活技能與生活白因子同好相性規格書 shard-b §2、§4；PROG-2-10600
/**
 * LifeSkillHighPerks.ts — 高等級生活技能四類好處的讀取介面（純邏輯，不依賴 cc）
 *
 * 四類好處：個性台詞與互動（怪癖池）、內政生產（生活層效果）、戰場小加成（戰場層效果，暫定）、可傳承（白因子）。
 * 門檻：技能等級 < `whiteFactorMinLv`（life-skills-config.json）時四類皆不生效。
 * 數值來源：life-skill-catalog.json 的 quirks，與 life-skills-config.json／life-skill-catalog.json 的 factorEffect（每星增量）。
 * 不負責：怪癖抽取（呼叫端以注入的亂數決定）、內政公式、戰場套用、傳承抽樣。只提供讀取值與套用接點。
 * Unity 對照：一個唯讀的好處查詢服務，輸入等級與星數，輸出各類好處的數值與旗標。
 */
import { DEFAULT_LIFE_SKILLS, type LifeSkillsConfig } from './LifeSkills';
import { DEFAULT_LIFE_CATALOG, type LifeSkillCatalogFile, type LifeCatalogQuirk } from './LifeSkillCatalog';

/** 戰場小加成的標記文字 i18n key（life.perk.battleNote.pending）；數值未經戰場專家確認前一律顯示此標記，由 UI 翻譯。 */
export const HIGH_PERK_BATTLE_NOTE = 'life.perk.battleNote.pending';

/** 滿級（Lv5）額外怪癖的機率（規格 shard-b §4.4：Lv5 再有 25% 長出第 2 個）。 */
export const HIGH_PERK_LV5_EXTRA_QUIRK_CHANCE = 0.25;

export interface HighPerkPersonality {
    /** Lv 達門檻必得的怪癖槽數（0 或 1）。 */
    guaranteedQuirkSlots: number;
    /** 額外怪癖槽的機率（0 或 0.25）。 */
    extraQuirkChance: number;
    /** 可抽取的怪癖池（完整池，抽取由呼叫端完成）。 */
    quirkPool: LifeCatalogQuirk[];
}

export interface HighPerkEffectBlock {
    /** 已依星數換算的實際值（未達門檻或 0 星時為空物件）。 */
    values: Record<string, number>;
}

export interface HighPerkBattleBlock extends HighPerkEffectBlock {
    /** 恆為 true，表示戰場數值仍待戰場專家確認。 */
    provisional: true;
    note: typeof HIGH_PERK_BATTLE_NOTE;
}

export interface HighPerkInheritable {
    /** 是否可傳承（達門檻且技能有白因子）。 */
    eligible: boolean;
    factorKey: string | null;
    factorNameKey: string | null;
    /** 白因子抽樣的機率倍率，僅作讀取值（Lv5 為 lv5FactorRateMul，其餘 1）。 */
    rateMul: number;
}

export interface LifeSkillHighPerks {
    skillId: string;
    level: number;
    stars: number;
    /** 等級是否達好處門檻。 */
    unlocked: boolean;
    personality: HighPerkPersonality;
    domestic: HighPerkEffectBlock;
    battle: HighPerkBattleBlock;
    inheritable: HighPerkInheritable;
}

export interface LifeSkillHighPerksOpts {
    cfg?: LifeSkillsConfig;
    catalog?: LifeSkillCatalogFile;
}

/** 依星數把每星增量換算成實際值（與 LifeSkills.factorEffectAt 同規則：1～5★，*Cap／*Turns／*MinStars 不乘星數）。 */
function scaleByStars(perStar: Record<string, number>, stars: number): Record<string, number> {
    const out: Record<string, number> = {};
    if (stars <= 0) return out;
    const st = Math.max(1, Math.min(5, stars));
    for (const k of Object.keys(perStar)) {
        if (/(MinStars|Turns|Cap)$/.test(k)) { out[k] = perStar[k]; continue; }
        out[k] = Math.round(perStar[k] * st * 1e6) / 1e6;
    }
    return out;
}

/**
 * 讀取某技能在指定等級與星數下的高等級好處。
 * 技能不存在於目錄時回傳 null。
 */
export function resolveLifeSkillHighPerks(skillId: string, level: number, stars: number, opts: LifeSkillHighPerksOpts = {}): LifeSkillHighPerks | null {
    const cfg = opts.cfg ?? DEFAULT_LIFE_SKILLS;
    const catalog = opts.catalog ?? DEFAULT_LIFE_CATALOG;
    const catSkill = catalog.skills.find(s => s.id === skillId);
    if (!catSkill) return null;
    const cfgSkill = cfg.skills.find(s => s.id === skillId);

    const lv = Math.max(0, Math.min(cfg.maxLevel, Math.floor(level)));
    const st = Math.max(0, Math.min(5, Math.floor(stars)));
    const unlocked = lv >= cfg.whiteFactorMinLv;
    const isMax = lv >= cfg.maxLevel;

    // 效果來源：legacy 項在 life-skills-config.json，其餘在 life-skill-catalog.json。
    const fe = cfgSkill?.factorEffect ?? catSkill.factorEffect ?? { life: {}, combat: {} };
    const factorKey = cfgSkill?.factorKey ?? catSkill.factorKey ?? null;
    const factorNameKey = cfgSkill?.factorNameKey ?? catSkill.factorNameKey ?? null;
    const gateStars = unlocked ? st : 0;

    return {
        skillId,
        level: lv,
        stars: st,
        unlocked,
        personality: {
            guaranteedQuirkSlots: unlocked ? 1 : 0,
            extraQuirkChance: unlocked && isMax ? HIGH_PERK_LV5_EXTRA_QUIRK_CHANCE : 0,
            quirkPool: unlocked ? catSkill.quirks.slice() : [],
        },
        domestic: { values: scaleByStars(fe.life ?? {}, gateStars) },
        battle: {
            provisional: true,
            note: HIGH_PERK_BATTLE_NOTE,
            values: scaleByStars(fe.combat ?? {}, gateStars),
        },
        inheritable: {
            eligible: unlocked && factorKey !== null,
            factorKey,
            factorNameKey,
            rateMul: isMax ? cfg.lv5FactorRateMul : 1,
        },
    };
}

/**
 * 依好處決定本次獲得的怪癖（呼叫端注入 0～1 亂數）：必得槽數先各抽一個，再以 extraQuirkChance 決定是否多一個。
 * 池子不夠或未達門檻時回傳較少（或空）；不會重複抽到同一個怪癖。
 */
export function rollHighPerkQuirks(perks: LifeSkillHighPerks, rng: () => number): LifeCatalogQuirk[] {
    const pool = perks.personality.quirkPool.slice();
    const out: LifeCatalogQuirk[] = [];
    const draw = (): void => {
        if (pool.length === 0) return;
        const i = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
        out.push(pool.splice(i, 1)[0]);
    };
    for (let s = 0; s < perks.personality.guaranteedQuirkSlots; s++) draw();
    if (perks.personality.extraQuirkChance > 0 && rng() < perks.personality.extraQuirkChance) draw();
    return out;
}
