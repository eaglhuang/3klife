// @spec-source → 結緣系統（配種）.md (doc_spec_0028) §E §F §K §L、MVP遊戲驗證規格書.md (doc_spec_0045) §F、數值系統.md §F-2、血統理論系統.md (doc_spec_0011) §H
/**
 * BreedingSystem — 結緣（配種）規則與子嗣生成（純邏輯，不依賴 cc）
 *
 * 一次結緣：
 *   1. checkBreedingEligibility：年齡 ≥ 20、男女配對、存活且未卡片化、精力足夠、
 *      未達一生生育上限、母方不在待產期、3 代內無共同祖先
 *   2. 扣精力（父 -50 / 母 -100；確認結緣即扣，與受孕成敗無關）
 *   3. 擲受孕率；成功則母方進入待產（2 季，見 PREGNANCY_LOCK_SEASONS）、雙方生育次數 +1
 *   4. 由雙方祖譜組出子嗣的 14 人祖譜，算 EP_MVP、繼承因子、產生 0 歲子嗣
 *
 * EP_MVP = 50 + [共鳴 15] + [異脈 20] + [契合 25]；天命波動延後到 P1。
 *
 * Unity 對照：像 BreedingRules 這種純 C# static class，輸入兩份 GeneralData 與 System.Random，
 * 回傳新的 GeneralData；寫回名冊與存檔交給上層 Service（BreedingService）。
 */
import { clampCardBonus } from './InheritanceRulings';
import type { LineageAcademyInput } from './LineageAcademyBridge';
import { clanMarriageBlock } from './ClanMarriageRule';
import { diversityOfPair } from './DiversityFactor';
import { applyEpBonus, parentLegacyEp, rollEpBonus } from './EpLegacyBonus';
import { applyCompactLock, applyHeritageLock } from './FamilyCompact';
import { computeFamilyCompatibilityK } from './FamilyCompatibility';
import type { FamilyPairRecord } from './FamilySynergy';
import { applyLineageSynergy } from './LineageSynergy';
import { applyKinPurification, kinPurificationTargetsOf, type KinPurificationOutcome, type KinPurificationTarget } from './KinPurification';
import { atavismSeedsOf, peakFactorsOf } from './Atavism';
import type { AncestralPeak, GeneralConfig, GeneralGeneConfig, GeneralStatsConfig } from '../models/GeneralUnit';
import { toCanonicalRole, type CanonicalRole } from '../models/GeneralRole';
import type { PersonRecord } from '../models/PersonRegistry';
import { birthFrailRisk, BLOOD_FATIGUE_SCAN_GENERATIONS, childBloodFatigue, FRAIL_BIRTH_FLAG, FRAIL_VITALITY_MULTIPLIER, normalizeBloodFatigue, type BloodFatigueOutcome } from './BloodFatigue';
import type { RelationEventHit } from './RelationEvents';
import { createEmptyPedigree, Pedigree, PEDIGREE_SLOTS, PedigreeSlot, pedigreeSlotGeneration } from '../services/BloodlineGraph';
import {
    AncestorFactorSource,
    DEFAULT_ENABLED_FACTOR_COLORS,
    DEFAULT_MAX_INHERITED_FACTORS,
    FACTOR_POOL_RATE,
    FactorColor,
    FactorDictionary,
    InheritedFactor,
    inheritFactors,
    resolveFactorColor,
    toGeneConfigs,
} from './FactorInheritance';
import { expectedChildFactorPool } from './ChildFactorExpectation';
import { blueFactorInheritChance } from './BlueFactorInheritance';
import { GENERAL_STATUS_DEAD, RandomSource } from './GeneralAging';
import { analyzeTagResonance, KIN_RESONANCE_MIN_COUNT } from './KinRelation';
import { baseVitalityMaxOf } from './VitalityCap';
import { VITALITY_HIGH_THRESHOLD_PCT } from './VitalityBattleGate';
import { rollWildGene, STAR_JUMP_MAX_LEVEL, STAR_JUMP_STEP } from './WildGene';
import { lukMaxForGenes, luckThresholdEffects, type LuckThresholdEffects } from './LuckThresholds';
import { forceFatherTacticCopy } from './LuckTacticCopy';
import { applyFateInheritance } from './LuckFateInheritance';
import { applyBloodlineMutation } from './LuckBloodlineMutation';
import { PINK_TERRAIN_FACTOR_KEYS } from './BattleAptitude';
import { inheritChildAptitudes } from './ChildAptitudeInheritance';
import { ADULT_ONLY_AGE } from '../../shared/rules/AgeGate';
import { evaluateMarriageVitality, type MarriageVitalityResult } from './MarriageVitality';
import { applyClanTraditionSeed, getClanLineageRules, type ClanTradition } from './ClanTradition';
import { inheritCareerMarks } from './nurture/AcademyInheritAndMarks';
import { birthTalentOf, percentStatOf, type LayeredStatKey } from './StatLayers';

export interface BreedingRulesConfig {
    /** 受孕後母方待產凍結季數（2026-11-20 裁決：2 季） */
    pregnancyLockSeasons: number;
}

export const DEFAULT_BREEDING_RULES: Readonly<BreedingRulesConfig> = {
    pregnancyLockSeasons: 2,
};

/** 提親、婚配、結緣同一條門檻：滿 18（使用者 2026-12-28 裁定，取代 20）。數字只在 AgeGate 改 */
export const BREEDING_MIN_AGE = ADULT_ONLY_AGE;
export const FATHER_VIGOR_COST = 50;
export const MOTHER_VIGOR_COST = 100;
/** 2026-11-20 裁決（PROG-2-9180）：受孕後待產 2 季（原 4 季，對應 breeding-rules.json） */
export const PREGNANCY_LOCK_SEASONS = DEFAULT_BREEDING_RULES.pregnancyLockSeasons;
/** §K Inbreeding.BlockGenerations */
export const INBREEDING_BLOCK_GENERATIONS = 3;

export const CONCEPTION_BASE_RATE = 0.7;
export const CONCEPTION_RATE_CAP = 0.95;

export const EP_BASE = 50;
/** 標籤共鳴最高加成（doc_spec_1098：依 14 人祖譜最高同標籤次數階梯給分 5/10/15） */
export const EP_RESONANCE_BONUS = 15;
/** 完全外婚（14 格皆已知且無重複）：對齊 doc_spec_1098 §2 */
export const EP_OUTCROSS_BONUS = 10;
/** 史實契合（歷史情侶/夫妻配對）：對齊 doc_spec_1098 §2 */
export const EP_AFFINITY_BONUS = 10;
/** 滿精孕育：父母結緣時精力都高於上限 50%，對齊 doc_spec_1098 §2 */
export const EP_VITALITY_FULL_BONUS = 5;
/** 雙親基礎 EP 基準點：高於 65 提供正向血脈貢獻，低於 65 略為折減（doc_spec_0011 §I EP_Base） */
export const EP_PARENT_BASELINE = 65;
/** 14 人中同一標籤至少出現在幾位祖先身上才算共鳴 */
export const EP_RESONANCE_MIN_COUNT = KIN_RESONANCE_MIN_COUNT;

/** 同 Bloodline_ID 配對時子嗣 Vitality_Max × 0.7 */
export const INBREEDING_VITALITY_MULTIPLIER = 0.7;
/** 近親劣化：子嗣負面特質出現率 +50%（血脈理論 §近親劣化公式 Mutant_Rate(Negative) += 50%） */
export const INBREEDING_NEGATIVE_TRAIT_BONUS = 0.5;
/** 暫定（規格只寫「有機率純化」沒有數值）：近親時同名因子每個有 30% 機率 ★+1 */
export const INBREEDING_PURIFICATION_CHANCE = 0.3;
/** 暫定 Age_Factor 門檻（規格只有名稱沒有數值）：≤40 歲 ×1.0；41~45 歲 ×0.8；>45 歲 ×0.6 */
export const AGE_FACTOR_FULL_MAX_AGE = 40;
export const AGE_FACTOR_MID_MAX_AGE = 45;

export const CHILD_STATUS_MYSTERY = 'Mystery';

const STAT_KEYS: (keyof GeneralStatsConfig)[] = ['str', 'int', 'lea', 'pol', 'cha', 'luk'];

/** 結緣流程需要、但尚未正式進入 GeneralConfig 的欄位 */
export type BreedingGeneral = GeneralConfig & {
    fatherId?: string;
    motherId?: string;
    /** 傳承師（1.1.0 起）：新生子嗣直接帶雙親，與讀檔遷移結果一致 */
    mentorIds?: string[];
    /** 已親傳的子嗣次數 */
    breedingCount?: number;
    /** 傳宗秘藥加的上限（每武將最多 +1） */
    breedingCapBonus?: number;
    /** 母方待產剩餘季數；> 0 時不可再結緣 */
    pregnancySeasonsLeft?: number;
    /** 已轉為教官 / 支援卡，不再是親傳父母來源 */
    isMentorCard?: boolean;
    /** 寒門新血前 6 回合訓練加成（PROG-2-9181） */
    earlyTrainingBonus?: number;
    /** 佳話聯姻「文武並濟」初始 TP 加成（PROG-2-9181） */
    initialBonusTp?: number;
    /** 佳話聯姻「雙星輝映」前 12 回合覺醒率加成（PROG-2-9181） */
    earlyAwakenBonusPct?: number;
    /** 佳話聯姻觸發稱號 ID 列表（PROG-2-9181） */
    marriageEpithets?: string[];
    /** 出生時的 totalSeasonsElapsed */
    birthSeason?: number;
    /** 負面特質出現率加成（近親子嗣 +0.5，其餘 0） */
    negativeTraitRateBonus?: number;
    /** 血脈疲勞 h（G3 §F-1）；缺欄位視為 0 */
    bloodFatigue?: number;
};

export type BreedingBlockReason =
    | 'same-general'
    | 'father-not-male'
    | 'mother-not-female'
    | 'household-underage'
    | 'father-underage'
    | 'mother-underage'
    | 'father-dead'
    | 'mother-dead'
    | 'father-mentor-card'
    | 'mother-mentor-card'
    | 'father-low-vigor'
    | 'mother-low-vigor'
    | 'father-breeding-cap'
    | 'mother-breeding-cap'
    | 'mother-pregnant'
    | 'same-clan'
    | 'inbreeding';

/** 祖譜查詢介面；正式環境為 BloodlineGraph */
export interface PedigreeSource {
    getPedigree(uid: string): Pedigree;
    getPerson(uid: string): PersonRecord | null;
    commonAncestorDistance(uidA: string, uidB: string, maxGeneration?: number): number | null;
    commonAncestors?(uidA: string, uidB: string, maxGeneration?: number): string[];
}

/** 名將契合（史實 / 宿敵配對）判定；家族關係資料接上前預設為 false */
export type AffinityResolver = (father: GeneralConfig, mother: GeneralConfig) => boolean;

// ── 小工具 ─────────────────────────────────────────────────────────────────

export function isMale(general: GeneralConfig): boolean {
    const g = (general.gender ?? '').trim().toLowerCase();
    return g === '男' || g === 'male' || g === 'm';
}

export function isFemale(general: GeneralConfig): boolean {
    const g = (general.gender ?? '').trim().toLowerCase();
    return g === '女' || g === 'female' || g === 'f';
}

function isDead(general: GeneralConfig): boolean {
    return (general.status ?? '').toLowerCase() === GENERAL_STATUS_DEAD;
}

/** 父母雙方六維基礎屬性的總和（藍色 3 星因子機率的數值，FORM-08 PM 暫定：雙方合計，最大約 1200） */
export function baseStatTotalOf(father: GeneralConfig, mother: GeneralConfig): number {
    return [father, mother].reduce((total, general) => total + STAT_KEYS.reduce((sum, key) => sum + statOf(general, key), 0), 0);
}

export function statOf(general: GeneralConfig, key: keyof GeneralStatsConfig): number {
    // 遺傳一律用百分制戰鬥值（畢業生＝實力 ÷ 3.02、上限 120）；運氣不分層
    if (key !== 'luk') return birthTalentOf(general, key as LayeredStatKey) ?? percentStatOf(general, key as LayeredStatKey) ?? 50;
    const top = (general as unknown as Record<string, unknown>)[key];
    if (typeof top === 'number') return top;
    return general.stats?.[key] ?? 50;
}

function vigorOf(general: GeneralConfig): number {
    return general.vitality ?? general.maxVitality ?? baseVitalityMaxOf(general.gender);
}

function maxVigorOf(general: GeneralConfig): number {
    return general.maxVitality ?? general.vitality ?? baseVitalityMaxOf(general.gender);
}

/** 精力在高段（> 上限 50%，與 VitalityBattleGate 同一門檻）；上限無效視為未達 */
export function isVitalityFull(general: GeneralConfig): boolean {
    const max = maxVigorOf(general);
    if (!Number.isFinite(max) || max <= 0) return false;
    return (Math.max(0, vigorOf(general)) / max) * 100 > VITALITY_HIGH_THRESHOLD_PCT;
}

/**
 * 一生親傳上限（§L）：精力上限 < 90 → 3 次；90~119 → 4 次；≥ 120 → 5 次；傳宗秘藥最多再 +1。
 * （規格的 3 + floor(V/30) 寫法與其下方對照表不一致，這裡以對照表為準。）
 */
export function lifetimeBreedingCap(general: BreedingGeneral): number {
    const maxVigor = maxVigorOf(general);
    const base = maxVigor >= 120 ? 5 : maxVigor >= 90 ? 4 : 3;
    return base + Math.min(1, Math.max(0, general.breedingCapBonus ?? 0));
}

// ── 資格 ───────────────────────────────────────────────────────────────────

export interface BreedingEligibility {
    ok: boolean;
    reasons: BreedingBlockReason[];
    /** 共同祖先距離（null = 3 代內沒有） */
    commonAncestorDistance: number | null;
    /** 是否算近婚（血脈疲勞用）：同血脈，或 28 祖位內有共祖 */
    inbred: boolean;
}

export function checkBreedingEligibility(
    father: BreedingGeneral,
    mother: BreedingGeneral,
    pedigree?: Pick<PedigreeSource, 'commonAncestorDistance'> & Partial<Pick<PedigreeSource, 'getPedigree'>>,
): BreedingEligibility {
    const reasons: BreedingBlockReason[] = [];
    if (father.id === mother.id) reasons.push('same-general');
    if (!isMale(father)) reasons.push('father-not-male');
    if (!isFemale(mother)) reasons.push('mother-not-female');
    if ((father.age ?? 0) < BREEDING_MIN_AGE) reasons.push('father-underage');
    if ((mother.age ?? 0) < BREEDING_MIN_AGE) reasons.push('mother-underage');
    if (isDead(father)) reasons.push('father-dead');
    if (isDead(mother)) reasons.push('mother-dead');
    if (father.isMentorCard) reasons.push('father-mentor-card');
    if (mother.isMentorCard) reasons.push('mother-mentor-card');
    if (vigorOf(father) < FATHER_VIGOR_COST) reasons.push('father-low-vigor');
    if (vigorOf(mother) < MOTHER_VIGOR_COST) reasons.push('mother-low-vigor');
    if ((father.breedingCount ?? 0) >= lifetimeBreedingCap(father)) reasons.push('father-breeding-cap');
    if ((mother.breedingCount ?? 0) >= lifetimeBreedingCap(mother)) reasons.push('mother-breeding-cap');
    if ((mother.pregnancySeasonsLeft ?? 0) > 0) reasons.push('mother-pregnant');

    const distance = pedigree && father.id !== mother.id
        ? pedigree.commonAncestorDistance(father.id, mother.id, INBREEDING_BLOCK_GENERATIONS)
        : null;
    if (pedigree?.getPedigree) {
        // G3 §E #1：同父系擋下，外戚表親放行；血脈疲勞與純化另外算
        const block = father.id !== mother.id ? clanMarriageBlock(father.id, mother.id, pedigree as { getPedigree: PedigreeSource['getPedigree'] }) : null;
        if (block) reasons.push(block);
    } else if (distance !== null && distance <= INBREEDING_BLOCK_GENERATIONS) {
        reasons.push('inbreeding');
    }

    return { ok: reasons.length === 0, reasons, commonAncestorDistance: distance, inbred: isInbredPair(father, mother, pedigree) };
}

// ── 受孕率 ─────────────────────────────────────────────────────────────────

/** Vitality_Factor：精力比例 > 50% → 1.0；30~50% → 0.5；< 30% → 0.1（取雙方較低者） */
export function vitalityFactor(father: GeneralConfig, mother: GeneralConfig): number {
    const ratio = Math.min(vigorOf(father) / maxVigorOf(father), vigorOf(mother) / maxVigorOf(mother));
    if (ratio > 0.5) return 1;
    if (ratio >= 0.3) return 0.5;
    return 0.1;
}

/** Birth_Load_Factor = max(0.4, 1 − 0.15 × max(0, 母方已生次數 − 1)) */
export function birthLoadFactor(mother: BreedingGeneral): number {
    return Math.max(0.4, 1 - 0.15 * Math.max(0, (mother.breedingCount ?? 0) - 1));
}

/** 單方 Age_Factor（暫定數值，見 AGE_FACTOR_*）；年齡未知視為 1 */
export function parentAgeFactor(age: number | undefined): number {
    if (age === undefined || !Number.isFinite(age)) return 1;
    if (age <= AGE_FACTOR_FULL_MAX_AGE) return 1;
    if (age <= AGE_FACTOR_MID_MAX_AGE) return 0.8;
    return 0.6;
}

/**
 * 受孕率（以扣精力前的狀態計算）。
 * Final = min(Base × (1+CHA/200) × (1+LUK/200) × Vitality × Birth_Load × Age_Father × Age_Mother, 0.95)
 */
/** 套用母體來源倍率後的受孕率，仍不超過上限 0.95（FEM-02） */
export function applyConceptionMod(rate: number, mod: number): number {
    return Math.min(rate * (Number.isFinite(mod) && mod > 0 ? mod : 1), CONCEPTION_RATE_CAP);
}

export function conceptionRate(father: BreedingGeneral, mother: BreedingGeneral): number {
    const chaAvg = (statOf(father, 'cha') + statOf(mother, 'cha')) / 2;
    const lukAvg = (statOf(father, 'luk') + statOf(mother, 'luk')) / 2;
    const rate = CONCEPTION_BASE_RATE
        * (1 + chaAvg / 200)
        * (1 + lukAvg / 200)
        * vitalityFactor(father, mother)
        * birthLoadFactor(mother)
        * parentAgeFactor(father.age)
        * parentAgeFactor(mother.age);
    return Math.min(rate, CONCEPTION_RATE_CAP);
}

// ── 祖譜與 EP ──────────────────────────────────────────────────────────────

/** 子嗣的 14 人祖譜：F/M 為父母本人，其餘由父母各自的祖譜往上平移一代 */
export function buildChildPedigree(fatherId: string, motherId: string, source: Pick<PedigreeSource, 'getPedigree'>): Pedigree {
    const child = createEmptyPedigree();
    child.F = fatherId;
    child.M = motherId;
    const fatherSide = source.getPedigree(fatherId);
    const motherSide = source.getPedigree(motherId);
    for (const slot of PEDIGREE_SLOTS) {
        if (slot.length >= 3) continue;
        child[`F${slot}` as PedigreeSlot] = fatherSide[slot];
        child[`M${slot}` as PedigreeSlot] = motherSide[slot];
    }
    return child;
}

/** 一位祖先在 EP 與因子計算時用到的資料 */
export interface AncestorProfile {
    uid: string;
    tags: string[];
    factorIds: string[];
    genes?: GeneralGeneConfig[];
}

/**
 * 組出祖先資料：名冊裡有的武將（父母本人）用名冊的 genes / coreTags，
 * 其餘從 PersonRegistry 取 gene_refs / core_tags；兩邊都有時合併。
 */
export function resolveAncestorProfile(
    uid: string,
    source: Pick<PedigreeSource, 'getPerson'>,
    rosterLookup?: (uid: string) => GeneralConfig | undefined,
): AncestorProfile {
    const general = rosterLookup?.(uid);
    const person = source.getPerson(uid);
    const genes = (general?.genes ?? []).filter((g): g is GeneralGeneConfig & { id: string } => typeof g.id === 'string');
    const factorIds = unique([...genes.map((g) => g.id), ...(person?.gene_refs ?? [])]);
    const tags = unique([...(general?.coreTags ?? []), ...(person?.core_tags ?? []), ...factorIds]);
    return { uid, tags, factorIds, genes };
}

function unique<T>(list: T[]): T[] {
    return Array.from(new Set(list));
}

export interface EpBreakdown {
    ep: number;
    resonance: number;
    outcross: number;
    affinity: number;
    /** 雙親基礎 EP 貢獻加成（doc_spec_0011 §I EP_Base） */
    parentBonus?: number;
    /** 精力滿載加成（PROG-2-1511）；未達標為 0 */
    vitalityFull: number;
    /** 天命波動（PROG-2-0511）；預覽不擲骰時為 0 */
    fate: number;
    /** 出現在最多位祖先身上的標籤與次數 */
    topTag: string | null;
    topTagCount: number;
    /** 家風傳承達標（同標籤 ≥5 位祖先）；只判定，不加 EP（KIN-03） */
    familyTradition: boolean;
    rating: string;
}

/** 依 14 人祖譜最高同標籤次數階梯給分：3~4→+5、5~6→+10、≥7→+15（上限 EP_RESONANCE_BONUS） */
export function computeResonanceBonus(topTagCount: number): number {
    if (topTagCount >= 7) return EP_RESONANCE_BONUS;
    if (topTagCount >= 5) return 10;
    if (topTagCount >= KIN_RESONANCE_MIN_COUNT) return 5;
    return 0;
}

/**
 * 依雙親個人 EP 計算血脈貢獻加成（-10 ~ +20）。
 * 當雙親皆未提供 ep（純測試預設資料）時回傳 0，維持基準測試不變。
 */
export function computeParentEpBonus(fatherEp?: number, motherEp?: number): number {
    if (fatherEp === undefined && motherEp === undefined) return 0;
    const f = Number.isFinite(fatherEp) ? (fatherEp as number) : EP_BASE;
    const m = Number.isFinite(motherEp) ? (motherEp as number) : EP_BASE;
    const avg = (f + m) / 2;
    return Math.round(Math.max(-10, Math.min(20, (avg - EP_PARENT_BASELINE) * 0.5)));
}

/**
 * EP = 50 + [共鳴階梯 0~15] + [異脈 0/10] + [契合 0/10] + [親代貢獻 -10~+20] + [精力滿載 0/5]
 * - 共鳴：同一標籤（因子 id 或 core tag）在 14 人中出現 ≥3/+5、≥5/+10、≥7/+15
 * - 異脈：14 個位置都已知且沒有任何重複的人（doc_spec_1098：+10）
 * - 契合：史實 / 宿敵配對（doc_spec_1098：+10）
 * - 親代：雙親基礎 EP 平均對比基準 65 之折算貢獻
 * - 精力滿載：父母結緣時精力都在高段（doc_spec_1098：+5）
 */
export function computeEpMvp(
    pedigree: Pedigree,
    profiles: Map<string, AncestorProfile>,
    isHistoricalPair: boolean,
    parentsVitalityFull = false,
    parentEps?: { fatherEp?: number; motherEp?: number },
    familyCompatibilityK = 0,
): EpBreakdown {
    // 標籤統計統一走 KinRelation.analyzeTagResonance（KIN-03），與相性引擎同一份計法
    const ancestorTags = PEDIGREE_SLOTS.flatMap((slot) => {
        const uid = pedigree[slot];
        return uid ? [profiles.get(uid)?.tags ?? []] : [];
    });
    const { topTag, topTagCount, resonance: hasResonance, familyTradition } = analyzeTagResonance(ancestorTags);

    const uids = PEDIGREE_SLOTS.map((slot) => pedigree[slot]);
    const allKnown = uids.every((uid) => !!uid);
    // TODO(KIN-03 純血)：14 人全同族 +30 EP，待同族欄位資料定義後實作
    const resonance = hasResonance ? computeResonanceBonus(topTagCount) : 0;
    const outcross = allKnown && new Set(uids).size === PEDIGREE_SLOTS.length ? EP_OUTCROSS_BONUS : 0;
    const clampedK = Math.max(0, Math.min(15, Math.round(familyCompatibilityK)));
    const affinity = isHistoricalPair ? Math.max(EP_AFFINITY_BONUS, clampedK) : clampedK;
    const vitalityFull = parentsVitalityFull ? EP_VITALITY_FULL_BONUS : 0;
    const parentBonus = computeParentEpBonus(parentEps?.fatherEp, parentEps?.motherEp);
    const ep = EP_BASE + resonance + outcross + affinity + vitalityFull + parentBonus;
    return { ep, resonance, outcross, affinity, parentBonus, vitalityFull, fate: 0, topTag, topTagCount, familyTradition, rating: epRatingLabel(ep) };
}

/** 天命波動小區間（PM 裁定 2026-10-14，運氣屬性加入爆發力公式）：運氣平均 > 80 → +5～+15；< 40 → -5～-10；其餘 0 */
export const FATE_WAVE_HIGH_LUK_THRESHOLD = 80;
export const FATE_WAVE_LOW_LUK_THRESHOLD = 40;
export const FATE_WAVE_HIGH_RANGE: readonly [number, number] = [5, 15];
export const FATE_WAVE_LOW_RANGE: readonly [number, number] = [-10, -5];

/**
 * 天命波動：依父母平均 LUK 落在哪個區間，在區間內均勻擲一次。
 * 中段（40～80，含邊界）回傳 0 且不擲骰。LUK 缺省、負數或非有限值視為無資料，回傳 0 且不擲骰。
 * 只在進入區間時才擲骰，避免無謂改變其他測試的亂數序列。
 */
export function rollFateWave(parentAvgLuk: number, random: RandomSource): number {
    if (!Number.isFinite(parentAvgLuk) || parentAvgLuk <= 0) return 0;
    if (parentAvgLuk > FATE_WAVE_HIGH_LUK_THRESHOLD) {
        const [min, max] = FATE_WAVE_HIGH_RANGE;
        return min + random() * (max - min);
    }
    if (parentAvgLuk < FATE_WAVE_LOW_LUK_THRESHOLD) {
        const [min, max] = FATE_WAVE_LOW_RANGE;
        return min + random() * (max - min);
    }
    return 0;
}

/**
 * 把天命波動套到 EP：波動四捨五入為整數，總分與評級重算；不改輸入。
 * 重複套用時以 ep.fate 扣回舊值，結果不會疊加。
 */
export function applyFateWave(ep: EpBreakdown, wave: number): EpBreakdown {
    const fate = Number.isFinite(wave) ? Math.round(wave) : 0;
    const total = ep.ep - ep.fate + fate;
    return { ...ep, fate, ep: total, rating: epRatingLabel(total) };
}

/** UI_EP_RATING：≥ 90 天命之子 / 70~89 良才美質 / 50~69 中規中矩 / < 50 命途多舛 */
export function epRatingLabel(ep: number): string {
    if (ep >= 90) return '天命之子';
    if (ep >= 70) return '良才美質';
    if (ep >= 50) return '中規中矩';
    return '命途多舛';
}

/**
 * 爆發力字母等級（PROG-2-9171）：第一代結緣不給數字，只給 S～F 讓玩家有比較基準。
 * 門檻每 10 分一級，與 epRatingLabel 四段評語對齊（S＝天命之子、A/B＝良才美質、C/D＝中規中矩、E/F＝命途多舛）。
 */
export const EP_GRADE_THRESHOLDS: ReadonlyArray<{ readonly min: number; readonly grade: string }> = [
    { min: 90, grade: 'S' },
    { min: 80, grade: 'A' },
    { min: 70, grade: 'B' },
    { min: 60, grade: 'C' },
    { min: 50, grade: 'D' },
    { min: 40, grade: 'E' },
];
export const EP_GRADE_FLOOR = 'F';

export function epGradeLetter(ep: number): string {
    return EP_GRADE_THRESHOLDS.find((tier) => ep >= tier.min)?.grade ?? EP_GRADE_FLOOR;
}

/** 依祖譜位置組出因子來源（G1 → G3） */
export function buildFactorSources(pedigree: Pedigree, profiles: Map<string, AncestorProfile>): AncestorFactorSource[] {
    const sources: AncestorFactorSource[] = [];
    for (const slot of PEDIGREE_SLOTS) {
        const uid = pedigree[slot];
        if (!uid) continue;
        const profile = profiles.get(uid);
        if (!profile) continue;
        sources.push({ uid, generation: pedigreeSlotGeneration(slot), factorIds: profile.factorIds, genes: profile.genes });
    }
    return sources;
}

// ── 子嗣 ───────────────────────────────────────────────────────────────────

export interface CreateChildInput {
    /** 多樣性 D（G3 §J），折減生平功業的五維加成；未提供視為 1 */
    diversity?: number;
    id: string;
    father: BreedingGeneral;
    mother: BreedingGeneral;
    ep: EpBreakdown;
    factors: InheritedFactor[];
    pedigree: Pedigree;
    random: RandomSource;
    dictionary?: FactorDictionary;
    birthSeason?: number;
    /** 傳承卡單項加成（12/22 裁定上限 +10，由 clampCardBonus 夾制）；省略即不加。只影響最終五維，不另存。 */
    cardBonus?: Partial<Record<keyof GeneralStatsConfig, number>>;
}

/** 父母同一 Bloodline_ID 視為同源血脈，子嗣 Vitality_Max × 0.7 */
export function isSameBloodline(father: GeneralConfig, mother: GeneralConfig): boolean {
    return !!father.bloodlineId && father.bloodlineId === mother.bloodlineId;
}

/** 近婚 I（G3 §F-1）：同血脈，或 28 祖位內有共祖；其餘算完整外婚 O */
export function isInbredPair(father: GeneralConfig, mother: GeneralConfig, pedigree?: Pick<PedigreeSource, 'commonAncestorDistance'>): boolean {
    if (isSameBloodline(father, mother)) return true;
    if (!pedigree || father.id === mother.id) return false;
    return pedigree.commonAncestorDistance(father.id, mother.id, BLOOD_FATIGUE_SCAN_GENERATIONS) !== null;
}

/** 外戚血脈純化可判的因子；同血脈走近親純化，這裡回空 */
export function kinPurificationTargets(
    father: GeneralConfig,
    mother: GeneralConfig,
    pedigree: Pick<PedigreeSource, 'commonAncestors'>,
    lookup: (uid: string) => GeneralConfig | undefined,
    dictionary?: FactorDictionary,
): KinPurificationTarget[] {
    if (isSameBloodline(father, mother)) return [];
    return kinPurificationTargetsOf(pedigree.commonAncestors?.(father.id, mother.id, BLOOD_FATIGUE_SCAN_GENERATIONS) ?? [], lookup, dictionary);
}

/** Base_Stat = (父 + 母) / 2 × (EP / 100) */
export function childBaseStat(fatherStat: number, motherStat: number, ep: number): number {
    return Math.max(1, Math.round(((fatherStat + motherStat) / 2) * (ep / 100)));
}

/**
 * 近親純化：同名因子（inheritFactors 合併時 sourceUids ≥ 2）有機率 ★+1，未達 maxLevel 才會升。
 * 只應在近親配對時呼叫；非近親不呼叫，因此不消耗額外亂數。
 */
export function applyInbreedingPurification(
    factors: InheritedFactor[],
    random: RandomSource,
    dictionary?: FactorDictionary,
    chance: number = INBREEDING_PURIFICATION_CHANCE,
): InheritedFactor[] {
    return factors.map((factor) => {
        if (factor.sourceUids.length < 2) return factor;
        const maxLevel = dictionary?.get(factor.id)?.maxLevel ?? 5;
        if (factor.level >= maxLevel) return factor;
        return random() < chance ? { ...factor, level: factor.level + 1 } : factor;
    });
}

/**
 * 血統活性 Wild Gene（BLT-07）：每個因子以來源世代擲一次 rollWildGene，命中則星級 +STAR_JUMP_STEP，封頂於字典 maxLevel。
 * 暫定接線方式：Wild Gene 的命中本身就是跳升，不再套 applyStarJump 的第二次基礎機率（WildGene.ts 註明組合方式另定）。
 * 只在一般配對呼叫；近親配對走純化，不額外擲變異，維持既有亂數序列。
 */
export function applyWildGeneMutation(
    factors: InheritedFactor[],
    random: RandomSource,
    dictionary?: FactorDictionary,
): InheritedFactor[] {
    return factors.map((factor) => {
        if (!rollWildGene(factor.generation, random)) return factor;
        const maxLevel = Math.min(STAR_JUMP_MAX_LEVEL, dictionary?.get(factor.id)?.maxLevel ?? STAR_JUMP_MAX_LEVEL);
        if (factor.level >= maxLevel) return factor;
        return { ...factor, level: Math.min(maxLevel, factor.level + STAR_JUMP_STEP), wildGene: true };
    });
}

/**
 * 子嗣職能（暫定，PM）：教官只由 Support 與退役轉化而來，子嗣不直接成為 Mentor。
 * 先取父親的規格職能；父親是 Mentor 或沒有時改用母親；兩者都不行就填 Combat。存檔六表 generals.role 為必填。
 */
export function childRoleOf(fatherRole: unknown, motherRole: unknown): CanonicalRole {
    for (const raw of [fatherRole, motherRole]) {
        const role = toCanonicalRole(raw);
        if (role && role !== 'Mentor') return role;
    }
    return 'Combat';
}

export function createChild(input: CreateChildInput): BreedingGeneral {
    const { father, mother, ep } = input;
    const gender = input.random() < 0.5 ? '男' : '女';
    const stats: GeneralStatsConfig = {};
    const legacyEp = parentLegacyEp(father.ep ?? EP_BASE, mother.ep ?? EP_BASE);
    for (const key of STAT_KEYS) {
        const base = childBaseStat(statOf(father, key), statOf(mother, key), ep.ep);
        stats[key] = key === 'luk' ? base : applyEpBonus(base, Math.round(rollEpBonus(legacyEp, input.random) * (input.diversity ?? 1)));
    }
    if (input.cardBonus) {
        for (const key of STAT_KEYS) {
            const bonus = clampCardBonus(input.cardBonus[key] ?? 0);
            if (bonus > 0) stats[key] = (stats[key] ?? 0) + bonus;
        }
    }
    const genes = toGeneConfigs(input.factors, input.dictionary);
    // LUK 上限依子嗣自身的紫因子計算（LUK-03，PROG-2-1166）
    stats.luk = Math.min(stats.luk ?? 0, lukMaxForGenes(genes));
    const inbred = isSameBloodline(father, mother);
    const maxVitality = Math.round(((maxVigorOf(father) + maxVigorOf(mother)) / 2) * (inbred ? INBREEDING_VITALITY_MULTIPLIER : 1));
    const hp = Math.max(1, Math.round(((father.hp + mother.hp) / 2) * (ep.ep / 100)));
    const inheritedAptitudes = inheritChildAptitudes(father, mother);

    return {
        id: input.id,
        name: `${father.name}之${gender === '男' ? '子' : '女'}`,
        faction: father.faction,
        gender,
        age: 0,
        status: CHILD_STATUS_MYSTERY,
        hp,
        currentHp: hp,
        ...stats,
        stats,
        ...inheritedAptitudes,
        vitality: maxVitality,
        maxVitality,
        ep: ep.ep,
        epRating: ep.rating,
        bloodlineId: father.bloodlineId,
        role: childRoleOf(father.role, mother.role),
        parentsSummary: `父：${father.name} / 母：${mother.name}`,
        genes,
        ancestor_chain: PEDIGREE_SLOTS.map((slot) => input.pedigree[slot]).filter((uid): uid is string => !!uid),
        hiddenFlags: inbred ? ['mystery-phase', 'inbreeding-penalty'] : ['mystery-phase'],
        negativeTraitRateBonus: inbred ? INBREEDING_NEGATIVE_TRAIT_BONUS : 0,
        fatherId: father.id,
        motherId: mother.id,
        mentorIds: [father.id, mother.id],
        breedingCount: 0,
        birthSeason: input.birthSeason,
    };
}

// ── 一次完整結緣 ───────────────────────────────────────────────────────────

/**
 * 結緣模式標記（Data Schema Breeding_Mode）。Peace_Lineage 只是標記，仍沿用同一套資格與扣費規則。
 * 退役但仍為活體的武將可走 Peace_Lineage；已卡片化（教官／支援卡）者由 isMentorCard 規則擋下。
 */
export type BreedingMode = 'Standard' | 'Peace_Lineage';

export interface BreedingRequest {
    father: BreedingGeneral;
    /** 世交合譜鎖定的因子（G3 §F-3 途徑②）；受孕成功時必傳 */
    lockedFactorId?: string;
    /** 父系家傳鎖定的因子（G3 §F-3 途徑①）；與合譜互斥，兩者都傳時合譜優先 */
    heritageFactorId?: string;
    /** 選填；舊呼叫端不傳時視為 Standard */
    mode?: BreedingMode;
    mother: BreedingGeneral;
    /** 選填：母體來源倍率（femaleSourceConceptionMod，FEM-02）；不傳視為 1 */
    motherConceptionMod?: number;
    /** 選填：史實配對受孕率倍率（宿敵 0.7，KIN-04）；與母體倍率相乘，不傳視為 1 */
    historicalConceptionMod?: number;
    /** 選填：季節受孕率倍率（冬季結緣佳期 +10%，TIME-08）；不傳視為 1 */
    seasonConceptionMod?: number;
    /** 選填：道具受孕率倍率（安胎藥 ×1.5，ITM-04b）；不傳視為 1 */
    itemConceptionMod?: number;
    pedigree: PedigreeSource;
    random: RandomSource;
    childId: string;
    birthSeason?: number;
    dictionary?: FactorDictionary;
    enabledColors?: readonly FactorColor[];
    maxFactors?: number;
    /** 選填：學府結業轉出的道場輸入（師恩加成＋結業因子進池）；不傳＝舊行為 */
    academyInput?: LineageAcademyInput | null;
    /** 選填：傳承卡單項加成（單項上限 +10，由 createChild 夾制）；不傳＝不加。目前沒有現成資料來源，由呼叫端提供。 */
    cardBonus?: CreateChildInput['cardBonus'];
    isHistoricalPair?: AffinityResolver;
    /** 選填：兩族近 6 名已成材子代滑動窗內通婚次數（門風契合 K 用） */
    qualifiedMarriagesInWindow?: number;
    /** 選填：世交紀錄（門風契合 K 自動換算滑動窗） */
    pairRecord?: FamilyPairRecord;
    /** 用來取名冊裡武將的 genes（父母本人、或曾在名冊出生的祖先） */
    rosterLookup?: (uid: string) => GeneralConfig | undefined;
    /** 選填：當前家族名冊（寒門新血判斷稀少姓氏用，PROG-2-9181） */
    roster?: readonly GeneralConfig[];
    /** 選填：Tier 2 以上已確立的郡望家風（PROG-2-9193 宗脈常駐保底 1★ 種子用） */
    clanTradition?: ClanTradition | null;
}

export type BreedingOutcome = 'blocked' | 'failed' | 'conceived';

export interface BreedingResult {
    /** 世交合譜真的保住了本來會被擠掉的因子（PROG-2-1813） */
    compactRescued?: boolean;
    /** 父系家傳真的保住了原本會流失的因子 */
    heritageRescued?: boolean;
    /** 門風連攜升星的因子 id（PROG-2-1818） */
    lineageSynergyFactorId?: string;
    /** 外戚血脈純化升星的結果（PROG-2-1819） */
    kinPurification?: KinPurificationOutcome;
    /** 寒門新血 × 佳話聯姻結算結果（PROG-2-9181） */
    marriageVitality?: MarriageVitalityResult;
    /** Tier 2 宗脈常駐保底附帶的家風種子（PROG-2-9193） */
    clanTraditionSeeded?: { factorId: string; displayName: string; stars: number };
    outcome: BreedingOutcome;
    /** 用了受孕道具仍失敗時，父母各返還的慰問精力（doc_spec_0315 §4，PROG-2-2109） */
    vitalityRefund?: { father: number; mother: number };
    /** 本次結緣新觸發的治理關係事件（KIN-08，例如宿敵配種）；blocked 時不產生 */
    relationEvents?: RelationEventHit[];
    /** 本次結緣的模式標記；舊呼叫端不傳時為 Standard */
    breedingMode?: BreedingMode;
    reasons: BreedingBlockReason[];
    conceptionRate: number;
    /** 結緣後的父母（blocked 時與輸入相同） */
    father: BreedingGeneral;
    mother: BreedingGeneral;
    child?: BreedingGeneral;
    childPedigree?: Pedigree;
    ep?: EpBreakdown;
    factors?: InheritedFactor[];
    /** 運氣特殊門檻旗標（LUK-06）：依父母平均 LUK 判定，只在受孕成功時有值；效果本身另卡套用 */
    luckEffects?: LuckThresholdEffects;
    /** 血脈疲勞結果；只有 conceived 才有 */
    bloodFatigue?: BloodFatigueOutcome;
}

/**
 * 14 人血統中攜帶各粉色地形因子的祖先數（APT-09）；沒有人攜帶的因子不列出。
 * 依人頭計算：近親時同一位祖先佔多席只算一次（裁決 2026-11-09 第 16b 題），
 * 否則近親反而更容易湊滿地形適性。已存進舊子嗣的祖先數不回補（第 16a 題）。
 * 與 computeEpMvp 的標籤統計（依席位）計法不同，不要合併。
 */
export function pinkFactorAncestorCounts(pedigree: Pedigree, profiles: ReadonlyMap<string, Pick<AncestorProfile, 'factorIds'>>): Record<string, number> {
    const counts: Record<string, number> = {};
    const counted = new Set<string>();
    for (const slot of PEDIGREE_SLOTS) {
        const uid = pedigree[slot];
        if (!uid || counted.has(uid)) continue;
        counted.add(uid);
        const factorIds = profiles.get(uid)?.factorIds ?? [];
        for (const id of Object.keys(PINK_TERRAIN_FACTOR_KEYS)) {
            if (factorIds.indexOf(id) >= 0) counts[id] = (counts[id] ?? 0) + 1;
        }
    }
    return counts;
}

/** 預覽 EP（結緣介面用），不消耗亂數也不改任何資料 */
export function previewBreedingEp(request: Omit<BreedingRequest, 'random' | 'childId'>): { pedigree: Pedigree; ep: EpBreakdown } {
    const pedigree = buildChildPedigree(request.father.id, request.mother.id, request.pedigree);
    const profiles = collectProfiles(pedigree, request);
    const historical = request.isHistoricalPair?.(request.father, request.mother) ?? false;
    const vitalityFull = isVitalityFull(request.father) && isVitalityFull(request.mother);
    const hasCommonAncestor = isInbredPair(request.father, request.mother, request.pedigree);
    const marriageVitality = evaluateMarriageVitality({
        father: request.father,
        mother: request.mother,
        hasCommonAncestor,
        roster: request.roster,
    });
    const highProposalBonus = (request.father.fromHighClanProposal || request.mother.fromHighClanProposal)
        ? getClanLineageRules().highClanProposal.synergyBonus
        : 0;
    const compatibility = computeFamilyCompatibilityK({
        fatherStats: {
            str: statOf(request.father, 'str'),
            int: statOf(request.father, 'int'),
            lea: statOf(request.father, 'lea'),
            pol: statOf(request.father, 'pol'),
            cha: statOf(request.father, 'cha'),
        },
        motherStats: {
            str: statOf(request.mother, 'str'),
            int: statOf(request.mother, 'int'),
            lea: statOf(request.mother, 'lea'),
            pol: statOf(request.mother, 'pol'),
            cha: statOf(request.mother, 'cha'),
        },
        qualifiedMarriagesInWindow: request.qualifiedMarriagesInWindow,
        pairRecord: request.pairRecord,
        epithetSynergyBonus: marriageVitality.synergyBonus + highProposalBonus,
    });
    return {
        pedigree,
        ep: computeEpMvp(pedigree, profiles, historical, vitalityFull, {
            fatherEp: request.father.ep,
            motherEp: request.mother.ep,
        }, compatibility.totalK),
    };
}

/** 子嗣可能繼承的一個因子：至少一位祖先進池的機率（不含星等與 5 格上限） */
export interface FactorPoolEntry {
    id: string;
    color: FactorColor;
    /** 1 − Π(1 − 進池率)，同因子多位祖先帶時機率疊加 */
    chance: number;
    displayName?: string;
}

/**
 * 預覽子嗣的因子池（名士預言與結緣預覽用），不消耗亂數也不改任何資料。
 * 進池機率交給 ChildFactorExpectation（與實際繼承 inheritFactors 同一套規則，含父母平均 LUK）。
 */
export function expectedFactorPool(
    request: Omit<BreedingRequest, 'random' | 'childId'>,
): FactorPoolEntry[] {
    const pedigree = buildChildPedigree(request.father.id, request.mother.id, request.pedigree);
    const sources = buildFactorSources(pedigree, collectProfiles(pedigree, request));
    const { factors } = expectedChildFactorPool(sources, {
        dictionary: request.dictionary,
        enabledColors: request.enabledColors,
        parentAvgLuk: (statOf(request.father, 'luk') + statOf(request.mother, 'luk')) / 2,
    });
    return factors.map((factor) => ({
        id: factor.factorId,
        color: factor.color,
        chance: factor.chance,
        displayName: request.dictionary?.get(factor.factorId)?.displayName,
    }));
}

function collectProfiles(
    pedigree: Pedigree,
    request: Pick<BreedingRequest, 'father' | 'mother' | 'pedigree' | 'rosterLookup'>,
): Map<string, AncestorProfile> {
    const lookup = (uid: string): GeneralConfig | undefined => {
        if (uid === request.father.id) return request.father;
        if (uid === request.mother.id) return request.mother;
        return request.rosterLookup?.(uid);
    };
    const profiles = new Map<string, AncestorProfile>();
    for (const slot of PEDIGREE_SLOTS) {
        const uid = pedigree[slot];
        if (uid && !profiles.has(uid)) profiles.set(uid, resolveAncestorProfile(uid, request.pedigree, lookup));
    }
    return profiles;
}

/**
 * 執行一次結緣。回傳新的父母與子嗣物件，不修改輸入。
 * 亂數消耗順序：受孕 → 因子（依祖譜位置）→ 子嗣性別。
 */
export function breed(request: BreedingRequest): BreedingResult {
    return { ...runBreeding(request), breedingMode: request.mode ?? 'Standard' };
}

type AncestorRequest = Pick<BreedingRequest, 'father' | 'mother' | 'pedigree' | 'rosterLookup'>;

const GRANDPARENT_SLOTS: readonly PedigreeSlot[] = ['FF', 'FM', 'MF', 'MM'];
const MATERNAL_ANCESTOR_SLOTS: readonly PedigreeSlot[] = ['MF', 'MM', 'MFF', 'MFM', 'MMF', 'MMM'];

function ancestralPeaksAt(slot: PedigreeSlot, request: AncestorRequest, pedigree: Pedigree, profiles: Map<string, AncestorProfile>): AncestralPeak[] {
    const uid = pedigree[slot];
    if (!uid) return [];
    return peakFactorsOf(profiles.get(uid)?.genes, request.rosterLookup?.(uid)?.name ?? request.pedigree.getPerson(uid)?.name ?? uid);
}

function childAtavismSeeds(request: AncestorRequest, pedigree: Pedigree, profiles: Map<string, AncestorProfile>): AncestralPeak[] {
    const { father, mother } = request;
    const grandPeaks = GRANDPARENT_SLOTS.flatMap((slot) => ancestralPeaksAt(slot, request, pedigree, profiles));
    return atavismSeedsOf([...grandPeaks, ...(father.peakFactors ?? []), ...(mother.peakFactors ?? [])], father.genes, mother.genes);
}

/** 這對所生子嗣出生時會帶的隔代種子（不改資料、不擲骰，PROG-2-1833） */
export function previewAtavismSeeds(request: AncestorRequest): AncestralPeak[] {
    const pedigree = buildChildPedigree(request.father.id, request.mother.id, request.pedigree);
    return childAtavismSeeds(request, pedigree, collectProfiles(pedigree, request));
}

/** 隔代復興的資料在出生時定值，只在有內容時才寫，不動沒有高星祖先的子嗣 */
function stampAncestralPeaks(child: BreedingGeneral, request: BreedingRequest, pedigree: Pedigree, profiles: Map<string, AncestorProfile>): void {
    const { father, mother } = request;
    const peaks = [...peakFactorsOf(father.genes, father.name), ...peakFactorsOf(mother.genes, mother.name)];
    if (peaks.length > 0) child.peakFactors = peaks;
    const seeds = childAtavismSeeds(request, pedigree, profiles);
    if (seeds.length > 0) child.atavismSeeds = seeds;
    const peaksAt = (slot: PedigreeSlot): AncestralPeak[] => ancestralPeaksAt(slot, request, pedigree, profiles);
    const maternal = atavismSeedsOf([...peakFactorsOf(mother.genes, mother.name), ...MATERNAL_ANCESTOR_SLOTS.flatMap(peaksAt), ...(mother.peakFactors ?? [])], undefined, undefined);
    if (maternal.length > 0) {
        child.maternalLine = { motherId: mother.id, motherParentIds: [mother.fatherId, mother.motherId].filter((uid): uid is string => !!uid), factors: maternal };
    }
}

function runBreeding(request: BreedingRequest): Omit<BreedingResult, 'breedingMode'> {
    const eligibility = checkBreedingEligibility(request.father, request.mother, request.pedigree);
    const conceptionMod = (request.motherConceptionMod ?? 1) * (request.historicalConceptionMod ?? 1) * (request.seasonConceptionMod ?? 1) * (request.itemConceptionMod ?? 1);
    const rate = applyConceptionMod(conceptionRate(request.father, request.mother), conceptionMod);
    if (!eligibility.ok) {
        return { outcome: 'blocked', reasons: eligibility.reasons, conceptionRate: rate, father: request.father, mother: request.mother };
    }

    const father: BreedingGeneral = { ...request.father, vitality: vigorOf(request.father) - FATHER_VIGOR_COST };
    const mother: BreedingGeneral = { ...request.mother, vitality: vigorOf(request.mother) - MOTHER_VIGOR_COST };

    if (request.random() >= rate) {
        return { outcome: 'failed', reasons: [], conceptionRate: rate, father, mother };
    }

    father.breedingCount = (father.breedingCount ?? 0) + 1;
    mother.breedingCount = (mother.breedingCount ?? 0) + 1;
    mother.pregnancySeasonsLeft = PREGNANCY_LOCK_SEASONS;

    const { pedigree, ep: previewEp } = previewBreedingEp(request);
    const profiles = collectProfiles(pedigree, request);
    const sources = buildFactorSources(pedigree, profiles);
    const factors = inheritFactors(sources, {
        random: request.random,
        dictionary: request.dictionary,
        enabledColors: request.enabledColors,
        maxFactors: request.maxFactors,
        parentAvgLuk: (statOf(request.father, 'luk') + statOf(request.mother, 'luk')) / 2,
        blueFactorChance: blueFactorInheritChance(baseStatTotalOf(request.father, request.mother)),
        academyInput: request.academyInput,
    });
    const inbred = isSameBloodline(request.father, request.mother);
    const purified = inbred ? applyInbreedingPurification(factors, request.random, request.dictionary) : factors;
    const finalFactors = inbred ? purified : applyWildGeneMutation(purified, request.random, request.dictionary);
    // 天命波動（PROG-2-0511）：父母平均 LUK × Random(-0.5, 1.5)，在子嗣生成前套用到 EP
    const parentAvgLuk = (statOf(request.father, 'luk') + statOf(request.mother, 'luk')) / 2;
    const ep = applyFateWave(previewEp, rollFateWave(parentAvgLuk, request.random));
    const luckEffects = luckThresholdEffects(parentAvgLuk);
    // 戰法強制複製（LUK ≥ 80，PROG-2-0874）→ 血統變異（LUK ≥ 95，PROG-2-0877）→ 天命傳承（LUK = 100，PROG-2-0878）
    const tacticFactors = luckEffects.forceTacticCopy
        ? forceFatherTacticCopy(finalFactors, request.father, request.dictionary, request.maxFactors ?? DEFAULT_MAX_INHERITED_FACTORS)
        : finalFactors;
    const bloodlineFactors = luckEffects.bloodlineMutation
        ? applyBloodlineMutation(tacticFactors, request.random, request.dictionary)
        : tacticFactors;
    const fatedFactors = luckEffects.fateInheritance
        ? applyFateInheritance(bloodlineFactors, sources, { random: request.random, dictionary: request.dictionary, enabledColors: request.enabledColors })
        : bloodlineFactors;
    const lockOptions = { dictionary: request.dictionary, enabledColors: request.enabledColors, maxFactors: request.maxFactors ?? DEFAULT_MAX_INHERITED_FACTORS };
    const heritageLocked = !request.lockedFactorId && !!request.heritageFactorId;
    const lockedFactors = request.lockedFactorId
        ? applyCompactLock(fatedFactors, request.lockedFactorId, request.father, request.mother, lockOptions)
        : request.heritageFactorId
            ? applyHeritageLock(fatedFactors, request.heritageFactorId, request.father, lockOptions)
            : fatedFactors;
    // 只走外婚：同血脈已有近親純化
    const kin = inbred
        ? { factors: lockedFactors, outcome: null }
        : applyKinPurification(lockedFactors, kinPurificationTargets(request.father, request.mother, request.pedigree, (uid) => request.rosterLookup?.(uid), request.dictionary), { random: request.random, dictionary: request.dictionary, priorityId: request.lockedFactorId });
    // 每胎只升一項：純化中了就不再判連攜
    const synergy = inbred || kin.outcome
        ? { factors: kin.factors, risen: null }
        : applyLineageSynergy(kin.factors, request.father, request.mother, { random: request.random, dictionary: request.dictionary, priorityId: request.lockedFactorId });
    const traditionSeedResult = applyClanTraditionSeed(
        synergy.factors,
        request.clanTradition,
        (factorId, stars): InheritedFactor => ({
            id: factorId,
            color: 'blue',
            level: Math.min(3, Math.max(1, Math.round(stars))) as 1 | 2 | 3,
            generation: 1,
            sourceUids: [request.father.id],
        }),
    );
    const childFactors = traditionSeedResult.factors;
    const child = createChild({
        id: request.childId,
        father: request.father,
        mother: request.mother,
        ep,
        factors: childFactors,
        diversity: diversityOfPair(request.father.id, request.mother.id, request.pedigree),
        pedigree,
        random: request.random,
        dictionary: request.dictionary,
        birthSeason: request.birthSeason,
        cardBonus: request.cardBonus,
    });
    stampAncestralPeaks(child, request, pedigree, profiles);
    const pinkAncestorCounts = pinkFactorAncestorCounts(pedigree, profiles);
    if (Object.keys(pinkAncestorCounts).length > 0) child.pinkAncestorCounts = pinkAncestorCounts;
    // 血脈疲勞放在最後擲，不打亂既有亂數序列
    const fatigueInbred = isInbredPair(request.father, request.mother, request.pedigree);
    const fatherFatigue = normalizeBloodFatigue(request.father.bloodFatigue);
    const motherFatigue = normalizeBloodFatigue(request.mother.bloodFatigue);
    const childFatigue = childBloodFatigue(fatherFatigue, motherFatigue, fatigueInbred);
    const frail = request.random() < birthFrailRisk(childFatigue, fatigueInbred);
    child.bloodFatigue = childFatigue;
    if (frail) {
        const frailVitality = Math.round((child.maxVitality ?? 0) * FRAIL_VITALITY_MULTIPLIER);
        child.maxVitality = frailVitality;
        child.vitality = frailVitality;
        child.hiddenFlags = [...(child.hiddenFlags ?? []), FRAIL_BIRTH_FLAG];
    }
    const bloodFatigue: BloodFatigueOutcome = { before: Math.max(fatherFatigue, motherFatigue), after: childFatigue, inbred: fatigueInbred, frail };
    const marriageVitality = evaluateMarriageVitality({
        father: request.father,
        mother: request.mother,
        hasCommonAncestor: fatigueInbred,
        roster: request.roster,
    });
    if (marriageVitality.freshBlood.active) {
        child.bloodFatigue = Math.max(0, childFatigue - marriageVitality.freshBlood.extraFatigueRecovery);
        child.earlyTrainingBonus = marriageVitality.freshBlood.earlyTrainingBonus;
    }
    if (marriageVitality.epithets.length > 0) {
        child.marriageEpithets = marriageVitality.epithets.map((e) => e.id);
        if (marriageVitality.bonusTp > 0) child.initialBonusTp = marriageVitality.bonusTp;
        if (marriageVitality.awakenRateBonus > 0) child.earlyAwakenBonusPct = marriageVitality.awakenRateBonus;
    }
    const inheritedMarks = inheritCareerMarks(request.father.careerMarks, request.mother.careerMarks, request.random);
    if (inheritedMarks.length > 0) {
        child.careerMarks = inheritedMarks;
    }

    return {
        bloodFatigue,
        marriageVitality,
        ...(traditionSeedResult.seeded && request.clanTradition ? {
            clanTraditionSeeded: {
                factorId: request.clanTradition.factorId,
                displayName: request.clanTradition.displayName,
                stars: getClanLineageRules().tradition.seedStarLevel,
            },
        } : {}),
        compactRescued: !heritageLocked && lockedFactors !== fatedFactors,
        heritageRescued: heritageLocked && lockedFactors !== fatedFactors,
        lineageSynergyFactorId: synergy.risen?.id,
        kinPurification: kin.outcome ?? undefined,
        outcome: 'conceived', reasons: [], conceptionRate: rate, father, mother, child, childPedigree: pedigree, ep, factors: childFactors,
        luckEffects,
    };
}

/**
 * 每季呼叫一次：母方待產倒數 −1。回傳本季待產結束的武將 id。
 */
export function advanceBreedingSeason(generals: BreedingGeneral[]): { generals: BreedingGeneral[]; pregnancyEnded: string[] } {
    const pregnancyEnded: string[] = [];
    const next = generals.map((general) => {
        const left = general.pregnancySeasonsLeft ?? 0;
        if (left <= 0) return general;
        const remaining = left - 1;
        if (remaining === 0) pregnancyEnded.push(general.id);
        return { ...general, pregnancySeasonsLeft: remaining };
    });
    return { generals: next, pregnancyEnded };
}

/**
 * 待產凍結（Pregnancy_Lock）：本季開始時仍在待產的母方，精力不隨季度回補。
 * before = 回補前名冊、after = 回補後名冊；回傳把待產者精力還原後的 after。
 */
export function holdPregnancyVigor(before: readonly BreedingGeneral[], after: readonly BreedingGeneral[]): BreedingGeneral[] {
    const held = new Map<string, number | undefined>();
    for (const general of before) {
        if ((general.pregnancySeasonsLeft ?? 0) > 0) held.set(general.id, general.vitality);
    }
    if (held.size === 0) return [...after];
    return after.map((general) => (held.has(general.id) ? { ...general, vitality: held.get(general.id) } : general));
}

/**
 * 舊存檔遷移（PROG-2-9180）：剩餘待產季數若超過新版上限（2 季），載入時夾到上限。
 */
export function clampRosterPregnancySeasons<T extends BreedingGeneral>(
    roster: readonly T[],
    maxSeasons: number = PREGNANCY_LOCK_SEASONS,
): T[] {
    const cap = Math.max(0, Math.floor(maxSeasons));
    return roster.map((general) => {
        const left = general.pregnancySeasonsLeft;
        if (typeof left === 'number' && left > cap) {
            return { ...general, pregnancySeasonsLeft: cap };
        }
        return general;
    });
}

/** 給 BloodlineGraph.registerChild 用的輕量人物記錄 */
export function toPersonRecord(child: BreedingGeneral): PersonRecord {
    return {
        uid: child.id,
        template_id: child.templateId ?? null,
        name: child.name,
        gender: child.gender,
        gene_refs: (child.genes ?? []).map((g) => g.id).filter((id): id is string => !!id),
        ep_base: child.ep ?? EP_BASE,
        faction: String(child.faction ?? 'unknown'),
        core_tags: child.coreTags,
        is_virtual: false,
    };
}
