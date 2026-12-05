// @spec-source → 培育系統.md (doc_spec_0026) §E §F-1 §F-2 §F-6 §I §N、教官系統（支援卡）.md (doc_spec_0027) §F-2 §F-4 §F-8、MVP遊戲驗證規格書.md (doc_spec_0045) §F
/**
 * NurtureSystem — 36 回合培育與教官加成（純邏輯，不依賴 cc）
 *
 * 一場培育：
 *   1. createNurtureSession：複製子嗣數值當鏡像快照（不動本體）、鎖定最多 6 位教官、骰第 1 回合教官站位
 *   2. executeRound ×36：玩家選「武力 / 智力 / 統率 / 政治 / 魅力 / 休息」→ 失敗判定 → 結算 → 骰下一回合站位
 *   3. graduate：實力層寫回本體、算評級與畢業標籤
 *
 * Stat_Gain = Training_Base × (1 + Mentor_Bonus) × (1 + Synergy_Bonus) × 爆發 × Growth_Modifier
 * MVP 先不做隨機事件（Event_Modifier = 0）、因子覺醒與戰法學習。
 * 所有函式都不改輸入物件，亂數由呼叫端注入，方便 headless 測試重現。
 *
 * Unity 對照：像一個 StateMachineBehaviour，每回合是一個 state；
 * 教官就是掛在 Session 上的 buff Component，每回合重新決定「站在哪一格」。
 */
import { CLAN_TRADITION_TRAINING_BONUS } from './ClanTradition';
import type { GeneralConfig, GeneralDualLayerStatConfig, GeneralGeneConfig, GeneralStatsConfig } from '../models/GeneralUnit';
import type { MentorCard } from '../models/MentorCard';
import { evaluateAwakeningTitle } from './AwakeningTitle';
import { PROWESS_SCALE_VERSION, prowessOnNewScale, talentBaseOf } from './nurture/ProwessScale';
import { RandomSource } from './GeneralAging';
import { applyPassiveSave, passiveSavingsOfSupport, totalVitalitySave, type MentorPassiveSavings } from './MentorPassiveSavings';
import type { UnveilingGeneral } from './Unveiling';
import { effectiveGrowthModifier } from './Unveiling';
import { earlyEnthusiasmRoundsLimit } from '../mind/MindMarriage';
import { HybridSkillSource, rollHybridTrigger } from './HybridSkill';
import { rollNurtureRoundEvents } from './NurtureEvents';
import { FactorDictionary, resolveFactorColor } from './FactorInheritance';
import { burstRateAtStar, MENTOR_STAR_TABLE, mentorStarPerks } from './MentorBreakthrough';
import { inspireEventsFromSupport, InspireEvent } from './MentorInspiration';
import { applyResonanceOutcomeToGeneral, type BloodlineResonanceLockedOutcome } from './BloodlineResonance';
import { surnameOf } from './VirtualAncestorGenerator';
import { findTriggeredSynergy, synergyTpBonus } from './MentorSynergy';
import { trainingGainBreakdown } from './TrainingGainFormula';
import { getMarriageVitalityRules } from './MarriageVitality';

export const NURTURE_TOTAL_ROUNDS = 36;
/** MCQ Q48：固定 6 教官槽，入學快照鎖定 */
export const NURTURE_MENTOR_SLOTS = 6;

export type TrainingKind = 'str' | 'int' | 'lea' | 'pol' | 'cha';
export const TRAINING_KINDS: readonly TrainingKind[] = ['str', 'int', 'lea', 'pol', 'cha'];
export type NurtureAction = TrainingKind | 'rest';

export type PhaseBlock = 'Foundation' | 'Midterm' | 'Sprint';

/** Training_Base：啟蒙 10~15 / 發奮 15~25 / 衝刺 25~40 */
export const TRAINING_BASE_RANGE: Record<PhaseBlock, readonly [number, number]> = {
    Foundation: [10, 15],
    Midterm: [15, 25],
    Sprint: [25, 40],
};

export const VIGOR_MAX = 100;
export const TRAINING_VIGOR_COST: readonly [number, number] = [15, 25];
export const REST_VIGOR_RECOVER: readonly [number, number] = [40, 60];
/** 紅色因子每級的精力回復加成（暫定：規格只寫「精力回復速度」，未給數值） */
export const RED_VIGOR_RECOVER_PER_LEVEL = 0.1;

/** 每次成功訓練的基礎 TP（教官系統 §F-2）；規格另有「固定 5 TP」的說法，採教官系統這條 */
export const BASE_TP_PER_TRAINING = 10;
/** 教官站在擅長格（爆發）：訓練點數 ×1.5 */
export const MENTOR_BURST_MULTIPLIER = 1.5;
/** 同格多一位教官 +10% */
export const SYNERGY_BONUS_PER_EXTRA_MENTOR = 0.1;
/** 教官星等 ★0~★5 的訓練效果倍率（教官系統 §F-4） */
export const MENTOR_STAR_EFFECT: readonly number[] = MENTOR_STAR_TABLE.map(entry => entry.trainingMultiplier);

/** 訓練失敗時獲得負面因子的機率；規格只說「有機率」，暫定 50% */
export const NEGATIVE_FACTOR_CHANCE = 0.5;

/**
 * 失敗回合出現負面特質的機率。近親子嗣加成 +50%（血脈理論 §近親劣化），採加法：0.5 + 0.5，上限 1。
 * 暫定：規格寫「+= 50%」，字面為加法；若企劃要乘法（×1.5），改這裡的公式即可。
 */
export function negativeFactorChance(bonus = 0): number {
    return Math.min(1, NEGATIVE_FACTOR_CHANCE + Math.max(0, bonus));
}
export const NEGATIVE_FACTORS: readonly string[] = ['挫敗', '厭學'];

/** 資質層（Talent 0~100）對應實力層（Prowess 0~2000）的上限倍率 */
export const PROWESS_PER_TALENT = 20;
/** 評級用五維和是 0~100 尺度；實力層 ÷2 換算（規格未定，暫定，可調） */
export const PROWESS_PER_RATING_POINT = 2;
export const RATING_STAT_CAP = 100;
export const RATING_THRESHOLDS = { S: 450, A: 350, B: 250 } as const;

/** 自動培育評級上限為 A（shard-a 限制條件）：S 降為 A */
export const AUTO_NURTURE_RATING_CAP: NurtureRating = 'A';
const RATING_ORDER: readonly NurtureRating[] = ['C', 'B', 'A', 'S'];

export function capAutoRating(rating: NurtureRating): NurtureRating {
    return RATING_ORDER.indexOf(rating) > RATING_ORDER.indexOf(AUTO_NURTURE_RATING_CAP) ? AUTO_NURTURE_RATING_CAP : rating;
}

export type NurtureRating = 'S' | 'A' | 'B' | 'C';
export type NurtureStatus = 'active' | 'completed' | 'abandoned';

export class NurtureError extends Error {}

/**
 * 培育中實際生效的教官（訓練加成參數）。
 * 與 models/MentorCard（退役當下的武將快照）不同：後者是「資料」，這個是「效果」；
 * 退役教官用 mentorFromCard() 轉換，其他來源（卡池、傭兵）直接組出這個型別。
 */
export interface TrainingMentor extends MentorPassiveSavings {
    id: string;
    name: string;
    /** 教官家族名，之後做世家保底時比對子嗣姓氏 */
    familyName?: string;
    /** 聯姻名門出身（G3 §F-2 世交太傅）；其他教官沒有此欄位 */
    familyUid?: string;
    /** 教官本人與其父母（G3 §F-3 母門擇承認母親與舅氏）；只有教官卡帶入的才有 */
    lineage?: { generalId: string; parentUids: string[] };
    /** 突破星等 0~5 */
    stars?: number;
    /** Mentor_TP：屬性獲得率與 TP 的加成（百分比，20 = +20%） */
    tpBonus: number;
    /** 指定屬性額外加成（百分比），如關羽武力 +20 */
    statBonus?: Partial<Record<TrainingKind, number>>;
    /** 擅長科目；站在這一格就是爆發（亮彩） */
    specialty: TrainingKind;
    /** 每回合站在擅長格的機率 0~1（Slot_Burst_Rate） */
    burstRate: number;
    /** 友情（曉蔭情誼，MENT-12 羈絆判定用）；缺值視為 0 */
    friendship?: number;
    /** 戰法靈感資料（只有支援卡才有）；friendshipBonusByStar 依星等索引，小數（0.2 = +20%） */
    inspire?: { events: InspireEvent[]; friendshipBonusByStar: number[] };
}

export interface NurtureRoundLog {
    round: number;
    phase: PhaseBlock;
    action: NurtureAction;
    success: boolean;
    vigorBefore: number;
    vigorAfter: number;
    failureRate: number;
    statGained: number;
    tpGained: number;
    /** 站在所選訓練格的教官 id */
    mentorsOnSlot: string[];
    burst: boolean;
    negativeFactor?: string;
    /** 本回合混種戰法觸發（只會在第一次觸發時為 true） */
    hybridTriggered?: boolean;
    /** 本回合因受傷而訓練無效（實力與 TP 歸零），下一回合跳過 */
    injured?: boolean;
    /** 本回合是受傷後被跳過的回合：不消耗精力、不加屬性，動作不生效 */
    skipped?: boolean;
    /** 本回合好感 +1 */
    affectionGained?: boolean;
    /** 本回合觸發的師友羈絆群組 id（MENT-12） */
    synergyId?: string;
}

/** 培育會話；全部是純資料，可直接 JSON 存檔（對應 Data Schema Nurture_Session） */
export interface NurtureSession {
    sessionId: string;
    childId: string;
    startSeason: number;
    /** 已完成的回合數 0~36 */
    round: number;
    /** 這次培育已辦過的開蒙禮、加冠禮（PROG-2-1821） */
    /** 'kaimeng' 為卡 A 新增：開蒙禮（RitualCeremonyModel）完成紀錄；切換點見卡 B（舊 enrollment 自動行為本卡不動） */
    ritesDone?: Array<'enrollment' | 'capping' | 'kaimeng'>;
    /** 這次培育已檢定過的中段血脈共鳴回合（PROG-2-9170） */
    resonanceRoundsDone?: number[];
    /** 這次培育中已觸發但尚未套用到名冊的共鳴結果（畢業時才正式寫入，放棄則不留在本體，PROG-2-9170） */
    resonancePending?: BloodlineResonanceLockedOutcome[];
    vigor: number;
    /** 鏡像快照：進入培育時的資質層，之後不再改變 */
    talent: Record<TrainingKind, number>;
    /** 本場累積的實力層 */
    prowess: Record<TrainingKind, number>;
    tp: number;
    /** 培育期間累積獲得的 TP 總和（只增不減；受傷撤回時同步扣回；戰法學習消耗不扣，PROG-2-0802） */
    totalTp?: number;
    growthModifier: number;
    /** 入學時鎖定的教官 */
    mentors: TrainingMentor[];
    /** 父母的戰法來源（混種戰法用）；沒有則不擲 */
    hybridSources?: { father?: HybridSkillSource; mother?: HybridSkillSource };
    /** 郡望家風對應的維度（G4 §F-1）；該維度修業效率提高。舊存檔沒有此欄位 */
    clanTraditionKind?: TrainingKind;
    /** 世交太傅伴讀的修業效率加成（G3 §F-2），入學時定值。舊存檔沒有此欄位 */
    synergyTutorBonus?: number;
    /** 雙親結緣當下心情帶動之開蒙前 4 回合幹勁倍率（PROG-2-9165） */
    earlyEnthusiasmMultiplier?: number;
    /** 寒門新血前 6 回合訓練加成（小數，PROG-2-9184） */
    earlyTrainingBonus?: number;
    /** 佳話聯姻「雙星輝映」前 12 回合覺醒率加成（小數，PROG-2-9184） */
    earlyAwakenBonusPct?: number;
    /** 混種戰法觸發的回合；尚未觸發為 undefined */
    hybridRound?: number;
    /** 累積好感次數（舊存檔可能沒有此欄位，視為 0） */
    affection?: number;
    /** 已觸發的戰法靈感鍵（教官 uid:事件 ID），同場只觸發一次；舊存檔沒有此欄位視為空 */
    inspiredKeys?: string[];
    /** 尚待跳過的回合數（受傷後設為 1；舊存檔可能沒有此欄位，視為 0） */
    skipRounds?: number;
    /** 開場時未鎖定的紅色因子總級數，影響休息的精力回復（舊存檔視為 0） */
    redGeneLevel?: number;
    /** 開場時子嗣的運氣（LUK），提高好感事件率（PROG-2-1349；舊存檔視為 0） */
    luk?: number;
    /** 即將進行的回合，每位教官站在哪一格（玩家選訓練前就看得到） */
    mentorSlots: Record<string, TrainingKind>;
    negativeFactors: string[];
    /** 近親子嗣的負面特質出現率加成（BLT-05，舊存檔沒有此欄位視為 0） */
    negativeTraitRateBonus?: number;
    log: NurtureRoundLog[];
    status: NurtureStatus;
    /** 本場已觸發的師友羈絆群組 id（一次性，MENT-12） */
    triggeredSynergies?: string[];
    /** 傳道模式紀錄（MENT-15，對應 Data Schema Mentoring_Mode_Log）：支援教官或英靈傳道 */
    mentoringModeLog?: Array<{ round: number; mode: 'Support' | 'Legendary_Mentoring'; sourceId: string; skillId?: string }>;
    /** 自動培育會話（NUR-14）：畢業評級上限 A */
    auto?: boolean;
}

// ── 小工具 ─────────────────────────────────────────────────────────────────

export function phaseOfRound(round: number): PhaseBlock {
    if (round <= 12) return 'Foundation';
    if (round <= 24) return 'Midterm';
    return 'Sprint';
}

function randInt(random: RandomSource, min: number, max: number): number {
    return min + Math.floor(random() * (max - min + 1));
}

function emptyStatRecord(): Record<TrainingKind, number> {
    return { str: 0, int: 0, lea: 0, pol: 0, cha: 0 };
}

function statOf(general: GeneralConfig, key: TrainingKind): number {
    const top = (general as unknown as Record<string, unknown>)[key];
    if (typeof top === 'number') return top;
    return general.stats?.[key] ?? 0;
}

/**
 * 失敗率（培育系統 §F-2）：
 * Vigor > 70 → 0%；30~70 → 1%~15% 線性；< 30 → 20%~60% 線性（Vigor 0 = 60%）
 */
export function failureRateForVigor(vigor: number): number {
    if (vigor > 70) return 0;
    if (vigor >= 30) return 0.01 + ((70 - vigor) / 40) * 0.14;
    return 0.2 + ((30 - Math.max(0, vigor)) / 30) * 0.4;
}

/**
 * 訓練失敗率（含教官突破 ★2「訓練機率 +3%」，PROG-2-1167）：
 * 站在本回合訓練格的教官取最高的成功率加成，從體力失敗率扣掉，最低 0。
 * 暫定：多位教官不疊加。
 */
export function trainingFailureRate(vigor: number, mentorsOnSlot: readonly TrainingMentor[]): number {
    const bonus = mentorsOnSlot.reduce((best, mentor) => Math.max(best, mentorStarPerks(mentor.stars).trainingSuccessBonus), 0);
    return Math.max(0, failureRateForVigor(vigor) - bonus);
}

function mentorStarEffect(mentor: TrainingMentor): number {
    const stars = Math.max(0, Math.min(5, Math.floor(mentor.stars ?? 0)));
    return MENTOR_STAR_EFFECT[stars];
}

/** 這位教官對指定科目提供的加成（小數，0.2 = +20%），已套用星等倍率 */
export function mentorBonusFor(mentor: TrainingMentor, kind: TrainingKind): number {
    return ((mentor.tpBonus + (mentor.statBonus?.[kind] ?? 0)) / 100) * mentorStarEffect(mentor);
}

/** 骰每位教官本回合站哪一格：burstRate 機率站擅長格，否則平均落在其餘 4 格 */
export function rollMentorSlots(mentors: readonly TrainingMentor[], random: RandomSource): Record<string, TrainingKind> {
    const slots: Record<string, TrainingKind> = {};
    for (const mentor of mentors) {
        // 兩次亂數固定都消耗，測試注入序列時位置才穩定
        const burstRoll = random();
        const otherRoll = random();
        if (burstRoll < mentor.burstRate) {
            slots[mentor.id] = mentor.specialty;
        } else {
            const others = TRAINING_KINDS.filter((kind) => kind !== mentor.specialty);
            slots[mentor.id] = others[Math.min(others.length - 1, Math.floor(otherRoll * others.length))];
        }
    }
    return slots;
}

// ── 開場 ───────────────────────────────────────────────────────────────────

export interface CreateNurtureSessionInput {
    sessionId: string;
    child: UnveilingGeneral;
    mentors: readonly TrainingMentor[];
    startSeason: number;
    random: RandomSource;
    /** 父母的戰法來源（領域）；沒有或缺一方時不會擲混種戰法 */
    hybridSources?: { father?: HybridSkillSource; mother?: HybridSkillSource };
    /** 家族的郡望家風維度；沒有家風或子嗣不是族人時不提供 */
    clanTraditionKind?: TrainingKind;
    synergyTutorBonus?: number;
    /** 用來判定基因顏色（紅色因子）；沒提供時只認 gene.type 的舊資料色名 */
    factorDictionary?: FactorDictionary;
}

export function validateMentors(mentors: readonly TrainingMentor[]): void {
    if (mentors.length > NURTURE_MENTOR_SLOTS) {
        throw new NurtureError(`教官最多 ${NURTURE_MENTOR_SLOTS} 位，收到 ${mentors.length} 位`);
    }
    const seen = new Set<string>();
    for (const mentor of mentors) {
        if (seen.has(mentor.id)) throw new NurtureError(`教官 ${mentor.id} 重複指派`);
        seen.add(mentor.id);
        if (!(mentor.burstRate >= 0 && mentor.burstRate <= 1)) {
            throw new NurtureError(`教官 ${mentor.id} 的 burstRate 必須在 0~1：${mentor.burstRate}`);
        }
        if (!TRAINING_KINDS.includes(mentor.specialty)) {
            throw new NurtureError(`教官 ${mentor.id} 的擅長科目不合法：${mentor.specialty}`);
        }
    }
}

/** 紅色因子總級數（只計未鎖定的基因）；暫定：規格未定義疊加方式，採級數加總 */
export function redGeneLevelOf(genes: readonly GeneralGeneConfig[] | undefined, dictionary?: FactorDictionary): number {
    if (!genes) return 0;
    return genes.reduce((sum, gene) => {
        if (gene.isLocked || !gene.id) return sum;
        return resolveFactorColor(gene.id, dictionary, gene) === 'red' ? sum + Math.max(0, gene.level ?? 0) : sum;
    }, 0);
}

export function createNurtureSession(input: CreateNurtureSessionInput): NurtureSession {
    validateMentors(input.mentors);
    const talent = emptyStatRecord();
    for (const kind of TRAINING_KINDS) talent[kind] = statOf(input.child, kind);
    const mentors = input.mentors.map((mentor) => ({ ...mentor, statBonus: mentor.statBonus ? { ...mentor.statBonus } : undefined }));
    const initialBonusTp = Math.max(0, Math.round((input.child as { initialBonusTp?: number }).initialBonusTp ?? 0));
    const earlyTrainingBonus = Math.max(0, (input.child as { earlyTrainingBonus?: number }).earlyTrainingBonus ?? 0);
    const earlyAwakenBonusPct = Math.max(0, (input.child as { earlyAwakenBonusPct?: number }).earlyAwakenBonusPct ?? 0);
    return {
        sessionId: input.sessionId,
        childId: input.child.id,
        startSeason: input.startSeason,
        round: 0,
        vigor: VIGOR_MAX,
        talent,
        prowess: emptyStatRecord(),
        tp: initialBonusTp,
        growthModifier: effectiveGrowthModifier(input.child),
        mentors,
        hybridSources: input.hybridSources ? { ...input.hybridSources } : undefined,
        clanTraditionKind: input.clanTraditionKind,
        synergyTutorBonus: input.synergyTutorBonus,
        earlyEnthusiasmMultiplier: (input.child as { earlyEnthusiasmMultiplier?: number }).earlyEnthusiasmMultiplier,
        earlyTrainingBonus: earlyTrainingBonus > 0 ? earlyTrainingBonus : undefined,
        earlyAwakenBonusPct: earlyAwakenBonusPct > 0 ? earlyAwakenBonusPct : undefined,
        mentorSlots: rollMentorSlots(mentors, input.random),
        negativeFactors: [],
        negativeTraitRateBonus: Math.max(0, (input.child as { negativeTraitRateBonus?: number }).negativeTraitRateBonus ?? 0),
        affection: 0,
        skipRounds: 0,
        redGeneLevel: redGeneLevelOf(input.child.genes, input.factorDictionary),
        luk: Math.max(0, (input.child as { luk?: number }).luk ?? 0),
        log: [],
        status: 'active',
    };
}

// ── 單回合 ─────────────────────────────────────────────────────────────────

export interface GainBreakdown {
    base: number;
    mentorBonus: number;
    synergyBonus: number;
    burst: boolean;
    growthModifier: number;
    gain: number;
}

/** 純公式：給定本回合基礎值與教官站位，算屬性獲得量（不擲骰） */
export function computeStatGain(
    session: Pick<NurtureSession, 'mentors' | 'mentorSlots' | 'growthModifier' | 'clanTraditionKind' | 'synergyTutorBonus' | 'earlyEnthusiasmMultiplier' | 'earlyTrainingBonus'> & { round?: number },
    kind: TrainingKind,
    base: number,
): GainBreakdown {
    const mentorBonus = session.mentors.reduce((sum, mentor) => sum + mentorBonusFor(mentor, kind), 0);
    const onSlot = session.mentors.filter((mentor) => session.mentorSlots[mentor.id] === kind);
    const synergyBonus = Math.max(0, onSlot.length - 1) * SYNERGY_BONUS_PER_EXTRA_MENTOR;
    const burst = onSlot.some((mentor) => mentor.specialty === kind);
    const earlyBonus = (session.round ?? 0) < earlyEnthusiasmRoundsLimit()
        ? Math.max(0, (session.earlyEnthusiasmMultiplier ?? 1) - 1)
        : 0;
    const freshBloodBonus = (session.round ?? 0) < getMarriageVitalityRules().vitalityRules.earlyTrainingTurns
        ? Math.max(0, session.earlyTrainingBonus ?? 0)
        : 0;
    // 走 FORM-01 總公式（TrainingGainFormula）：教官加值進加法區、資質即 growthModifier、
    // 同格協力走陪伴乘區、傾囊相授走傾囊乘區；運勢與人數補正尚無來源，以中性值帶入。
    const breakdown = trainingGainBreakdown({
        base,
        cardBonuses: session.mentors.map((mentor) => base * mentorBonusFor(mentor, kind)),
        generalGrowth: session.growthModifier - 1 + earlyBonus,
        baseMorale: 0,
        moraleBoosts: [],
        trainingBoosts: [
            synergyBonus,
            session.clanTraditionKind === kind ? CLAN_TRADITION_TRAINING_BONUS : 0,
            session.synergyTutorBonus ?? 0,
            freshBloodBonus,
            ...onSlot.map((mentor) => mentor.trainingRate ?? 0),
        ],
        friendshipBursts: burst ? [MENTOR_BURST_MULTIPLIER - 1] : [],
        extraCrowd: 0,
    });
    return { base, mentorBonus, synergyBonus, burst, growthModifier: session.growthModifier, gain: Math.max(1, Math.round(breakdown.gain)) };
}

export function computeTpGain(mentors: readonly TrainingMentor[], scale = 1): number {
    const bonus = mentors.reduce((sum, mentor) => sum + (mentor.tpBonus / 100) * mentorStarEffect(mentor), 0);
    return Math.round(BASE_TP_PER_TRAINING * (1 + bonus * scale));
}

/** 自動培育（NUR-14，shard-b F-5）：訓練獲取量 ×0.7、教官 TP 加成 ×0.5 */
export const AUTO_NURTURE_STAT_PENALTY = 0.7;
export const AUTO_NURTURE_TP_PENALTY = 0.5;

export interface ExecuteRoundOptions {
    /** 自動培育：不擲受傷／好感事件骰，獲取量與教官 TP 加成依 AUTO_* 懲罰 */
    auto?: boolean;
    /** 季節對訓練體力消耗的倍率（夏 ×1.25）；沒提供視為 1，不影響亂數順序 */
    trainingVigorMultiplier?: number;
}

const NO_ROUND_EVENTS = { injured: false, affection: false } as const;

/**
 * 執行一個回合，回傳新會話與本回合紀錄（不改輸入）。
 * 亂數消耗順序：休息 → 恢復量；訓練 → 失敗判定（失敗率 0 時不擲）、精力消耗、（成功）基礎值 / （失敗）負面因子判定與挑選；
 * 最後（回合未結束時）為下一回合骰教官站位。
 */
export function executeRound(
    source: NurtureSession,
    action: NurtureAction,
    random: RandomSource,
    options: ExecuteRoundOptions = {},
): { session: NurtureSession; log: NurtureRoundLog } {
    if (source.status !== 'active') throw new NurtureError(`培育會話 ${source.sessionId} 已結束（${source.status}）`);
    if (action !== 'rest' && !TRAINING_KINDS.includes(action)) throw new NurtureError(`不合法的訓練：${String(action)}`);

    const round = source.round + 1;
    const phase = phaseOfRound(round);
    const session: NurtureSession = {
        ...source,
        prowess: { ...source.prowess },
        negativeFactors: [...source.negativeFactors],
        log: [...source.log],
    };
    const vigorBefore = source.vigor;
    const log: NurtureRoundLog = {
        round,
        phase,
        action,
        success: true,
        vigorBefore,
        vigorAfter: vigorBefore,
        failureRate: 0,
        statGained: 0,
        tpGained: 0,
        mentorsOnSlot: [],
        burst: false,
        // 0112：每回合明確保存旗標，避免序列化省略 undefined；不改擲骰或規則。
        injured: false,
        skipped: false,
    };

    if ((source.skipRounds ?? 0) > 0) {
        // 受傷後的跳過回合：動作不生效，不擲任何結算骰
        session.skipRounds = (source.skipRounds ?? 0) - 1;
        log.skipped = true;
        log.success = false;
    } else if (action === 'rest') {
        const recovered = randInt(random, REST_VIGOR_RECOVER[0], REST_VIGOR_RECOVER[1]);
        const redBoost = 1 + RED_VIGOR_RECOVER_PER_LEVEL * (source.redGeneLevel ?? 0);
        session.vigor = Math.min(VIGOR_MAX, vigorBefore + Math.round(recovered * redBoost));
    } else {
        const failureRate = trainingFailureRate(vigorBefore, source.mentors.filter((mentor) => source.mentorSlots[mentor.id] === action));
        const failed = failureRate > 0 && random() < failureRate;
        // 教官卡 VITALITY_SAVE：帶著的教官體力消耗減免相加（封頂），乘算（PROG-2-1999，暫定）；沒帶卡時 ×1 不變
        const cost = Math.round(applyPassiveSave(randInt(random, TRAINING_VIGOR_COST[0], TRAINING_VIGOR_COST[1]) * (options.trainingVigorMultiplier ?? 1), totalVitalitySave(source.mentors)));
        session.vigor = Math.max(0, vigorBefore - cost);
        log.failureRate = failureRate;
        log.mentorsOnSlot = source.mentors.filter((mentor) => source.mentorSlots[mentor.id] === action).map((mentor) => mentor.id);

        if (failed) {
            log.success = false;
            if (random() < negativeFactorChance(session.negativeTraitRateBonus)) {
                const pool = NEGATIVE_FACTORS.filter((factor) => !session.negativeFactors.includes(factor));
                if (pool.length > 0) {
                    const factor = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
                    session.negativeFactors.push(factor);
                    log.negativeFactor = factor;
                }
            }
        } else {
            const [minBase, maxBase] = TRAINING_BASE_RANGE[phase];
            const breakdown = computeStatGain(source, action, randInt(random, minBase, maxBase));
            const gain = options.auto ? Math.max(1, Math.round(breakdown.gain * AUTO_NURTURE_STAT_PENALTY)) : breakdown.gain;
            const cap = source.talent[action] * PROWESS_PER_TALENT;
            const applied = Math.max(0, Math.min(gain, cap - session.prowess[action]));
            session.prowess[action] += applied;
            log.statGained = applied;
            log.burst = breakdown.burst;
            log.tpGained = computeTpGain(source.mentors, options.auto ? AUTO_NURTURE_TP_PENALTY : 1);
            grantNurtureTp(session, log.tpGained);
        }

        // 受傷 / 好感事件擲骰放在所有結算骰之後，既有的亂數順序不受影響；自動培育不觸發事件
        const events = options.auto ? NO_ROUND_EVENTS : rollNurtureRoundEvents(true, random, source.luk ?? 0);
        if (events.injured) {
            // 受傷：本回合訓練無效，實力與 TP 撤回，下一回合跳過
            session.prowess[action] -= log.statGained;
            grantNurtureTp(session, -log.tpGained);
            log.statGained = 0;
            log.tpGained = 0;
            log.burst = false;
            log.injured = true;
            session.skipRounds = 1;
        } else if (events.affection) {
            session.affection = (source.affection ?? 0) + 1;
            log.affectionGained = true;
        }
    }

    log.vigorAfter = session.vigor;
    session.round = round;
    if (session.hybridRound === undefined && session.hybridSources) {
        const { father, mother } = session.hybridSources;
        if (rollHybridTrigger(round, father, mother, random)) {
            session.hybridRound = round;
            log.hybridTriggered = true;
        }
    }
    session.log.push(log);
    // 師友羈絆（MENT-12）：一次性、回合上限內；自動培育不觸發事件
    if (!options.auto) {
        const synergy = findTriggeredSynergy({
            round,
            mentorIds: source.mentors.map((mentor) => mentor.id),
            friendship: Object.fromEntries(source.mentors.map((mentor) => [mentor.id, mentor.friendship ?? 0])),
            triggered: session.triggeredSynergies ?? [],
        });
        if (synergy) {
            const bonus = synergyTpBonus(synergy);
            session.triggeredSynergies = [...(session.triggeredSynergies ?? []), synergy.id];
            grantNurtureTp(session, bonus);
            log.tpGained += bonus;
            log.synergyId = synergy.id;
        }
    }
    if (round >= NURTURE_TOTAL_ROUNDS) {
        session.status = 'completed';
        session.mentorSlots = {};
    } else {
        session.mentorSlots = rollMentorSlots(session.mentors, random);
    }
    return { session, log };
}

/** 不做訓練地度過數回合（家學研習）：不扣精力、不加屬性，回合照走，走到最後一回合即完成 */
export function spendRoundsWithoutTraining(source: NurtureSession, count: number, random: RandomSource): NurtureSession {
    if (source.status !== 'active') throw new NurtureError(`培育會話 ${source.sessionId} 已結束（${source.status}）`);
    const session: NurtureSession = { ...source, log: [...source.log] };
    for (let i = 1; i <= count; i++) {
        const round = source.round + i;
        session.log.push({
            round,
            phase: phaseOfRound(round),
            action: 'rest',
            success: true,
            vigorBefore: source.vigor,
            vigorAfter: source.vigor,
            failureRate: 0,
            statGained: 0,
            tpGained: 0,
            mentorsOnSlot: [],
            burst: false,
            injured: false,
            skipped: true,
        });
    }
    session.round = source.round + count;
    if (session.round >= NURTURE_TOTAL_ROUNDS) {
        session.status = 'completed';
        session.mentorSlots = {};
    } else {
        session.mentorSlots = rollMentorSlots(session.mentors, random);
    }
    return session;
}

// ── 畢業 ───────────────────────────────────────────────────────────────────

/** 五維和（0~100 尺度）：每項實力層 ÷2、上限 100 */
export function computeRatingScore(prowess: Record<TrainingKind, number>): number {
    return TRAINING_KINDS.reduce(
        (sum, kind) => sum + Math.min(RATING_STAT_CAP, Math.floor(prowess[kind] / PROWESS_PER_RATING_POINT)),
        0,
    );
}

export function ratingOfScore(score: number): NurtureRating {
    if (score >= RATING_THRESHOLDS.S) return 'S';
    if (score >= RATING_THRESHOLDS.A) return 'A';
    if (score >= RATING_THRESHOLDS.B) return 'B';
    return 'C';
}

const TAG_BY_KIND: Record<TrainingKind, string> = {
    str: '猛將預備',
    lea: '統帥預備',
    int: '謀士預備',
    pol: '內政幹才',
    cha: '魅力人選',
};

/** 畢業標籤：實力層最高的兩項（同分依武力、智力、統率、政治、魅力順序）+ 職能路線 */
export function graduationTags(prowess: Record<TrainingKind, number>, careerClass?: string): string[] {
    const ranked = [...TRAINING_KINDS]
        .map((kind, index) => ({ kind, index }))
        .sort((a, b) => prowess[b.kind] - prowess[a.kind] || a.index - b.index)
        .filter((entry) => prowess[entry.kind] > 0)
        .slice(0, 2)
        .map((entry) => TAG_BY_KIND[entry.kind]);
    if (careerClass === 'Warrior') ranked.push('武官路線');
    else if (careerClass === 'Scholar') ranked.push('文官路線');
    return ranked;
}

/** 畢業後寫回本體的欄位（比照 BreedingGeneral 以延伸型別承載） */
/**
 * 培育 TP 增減（獲得為正、受傷撤回為負）：同步更新當前 TP 與累積 TP（PROG-2-0802）。
 * 累積 TP 只給演武聖境 Total_TP 用，戰法學習消耗不經過這裡。
 */
export function grantNurtureTp(session: NurtureSession, delta: number): void {
    session.tp += delta;
    session.totalTp = (session.totalTp ?? 0) + delta;
}

export type NurtureGraduate = UnveilingGeneral & {
    /** 實力層（Prowess） */
    prowess?: Record<TrainingKind, number>;
    graduationRating?: NurtureRating;
    graduatedSeason?: number;
    nurtureTp?: number;
    /** 畢業時的培育累積 TP 總和（演武聖境精華快照的 Total_TP，PROG-2-0802） */
    totalTp?: number;
    negativeFactors?: string[];
};

export interface GraduationResult {
    general: NurtureGraduate;
    rating: NurtureRating;
    ratingScore: number;
    tags: string[];
}

/**
 * 36 回合完成後結算：數值寫回本體；會話必須是 completed。
 * 天才子嗣依 evaluateAwakeningTitle 授予覺醒名號（畢業值 = 實力層；ancestorTagCounts 由呼叫端提供，沒有則視為 0）。
 */
export function graduate(
    session: NurtureSession,
    child: UnveilingGeneral,
    season?: number,
    options: { ancestorTagCounts?: Record<string, number> } = {},
): GraduationResult {
    if (session.status !== 'completed') throw new NurtureError(`培育會話 ${session.sessionId} 尚未完成（${session.status}）`);
    if (session.childId !== child.id) throw new NurtureError(`培育會話屬於 ${session.childId}，不是 ${child.id}`);

    const ratingScore = computeRatingScore(session.prowess);
    // 自動培育（session.auto）評級上限 A
    const rating = session.auto ? capAutoRating(ratingOfScore(ratingScore)) : ratingOfScore(ratingScore);
    const tags = graduationTags(session.prowess, child.careerClass);

    // 實力層改新刻度（PROG-2-10779，12/05 PM 裁定同一公式）：增益夾 500、結果夾在 [資質×17, 資質×20]；資質取結業當下 base，寫定後不回頭重算
    // 缺資質 base 的項目不換算、也不寫入未換算的培育增益（戰場 ÷17 會把它壓扁）：保留結業前的既有實力值，沒有則 0
    const priorProwess = (child as { prowess?: Partial<Record<TrainingKind, number>> }).prowess;
    const scaledProwess: Record<TrainingKind, number> = { ...session.prowess };
    for (const kind of TRAINING_KINDS) {
        const talent = talentBaseOf(child, kind);
        if (talent !== undefined) {
            scaledProwess[kind] = prowessOnNewScale(talent, session.prowess[kind]);
        } else {
            scaledProwess[kind] = priorProwess?.[kind] ?? child.dualLayerStats?.[kind]?.prowess ?? 0;
        }
    }
    const layers: Partial<Record<keyof GeneralStatsConfig, GeneralDualLayerStatConfig>> = { ...(child.dualLayerStats ?? {}) };
    for (const kind of TRAINING_KINDS) {
        layers[kind] = { ...layers[kind], prowess: scaledProwess[kind] };
    }
    const focus = [...TRAINING_KINDS].sort((a, b) => session.prowess[b] - session.prowess[a]).slice(0, 2);
    const general: NurtureGraduate = {
        ...child,
        dualLayerStats: layers,
        prowess: { ...scaledProwess },
        prowessScaleVersion: PROWESS_SCALE_VERSION,
        graduationRating: rating,
        graduatedSeason: season,
        nurtureTp: session.tp,
        totalTp: session.totalTp ?? 0,
        negativeFactors: [...session.negativeFactors],
        trainingProfile: {
            ...child.trainingProfile,
            sourceSessionId: session.sessionId,
            phaseBlock: 'Sprint',
            mentorModeLabel: 'Support',
            recommendedFocus: focus,
            graduationTags: tags,
        },
    };
    const awakening = evaluateAwakeningTitle({
        graduationRank: rating,
        graduationStats: session.prowess,
        ep: child.ep ?? 0,
        ancestorTagCounts: options.ancestorTagCounts,
    });
    if (awakening.title) general.awakeningTitle = awakening.title;

    let finalGeneral: UnveilingGeneral = general;
    for (const outcome of session.resonancePending ?? []) {
        finalGeneral = applyResonanceOutcomeToGeneral(finalGeneral, outcome) as UnveilingGeneral;
    }

    return { general: finalGeneral, rating, ratingScore, tags };
}

// ── 退役教官卡 → 培育教官 ───────────────────────────────────────────────────

const WARRIOR_KINDS: readonly TrainingKind[] = ['str', 'lea'];
const SCHOLAR_KINDS: readonly TrainingKind[] = ['int', 'pol'];

/** 退役教官轉換的預設值；規格沒有數值，暫定，可由呼叫端覆寫 */
export const MENTOR_CARD_DEFAULT_BURST_RATE = 0.5;
/** tpBonus = ep_snapshot ÷ 10（EP 50 → +5%，EP 90 → +9%） */
export const MENTOR_CARD_EP_PER_TP_POINT = 10;
/** 擅長科目的屬性加成 = 該項數值 ÷ 5（80 → +16%） */
export const MENTOR_CARD_STAT_PER_BONUS_POINT = 5;

/**
 * 把退役教官卡（PROG-2-0029 的 MentorCard）換算成培育教官。
 * - 擅長科目：武官取武力 / 統率較高者、文官取智力 / 政治較高者，沒有職能就五項取最高（同分依武、智、統、政、魅）
 * - 加成：tpBonus 看退役時的 EP，擅長科目另有屬性加成；星等取卡片的突破星等（沒有視為 0）
 * 帶支援卡資料時，擅長科目取 Training_Slot_Affinity 第一格、爆發率取 Slot_Burst_Rate（§F-8），不再用推算值與預設 0.5。
 * 爆發率再依突破星等成長（burstRateAtStar，每星 +3 個百分點、上限 80%）。
 * 教官不參與血統因子遺傳，這裡不讀 gene_refs。
 */
export function mentorFromCard(
    card: MentorCard,
    overrides: Partial<Pick<TrainingMentor, 'stars' | 'burstRate' | 'familyName'>> = {},
): TrainingMentor {
    const snapshot = card.generalSnapshot as UnveilingGeneral;
    const pool = snapshot.careerClass === 'Warrior' ? WARRIOR_KINDS : snapshot.careerClass === 'Scholar' ? SCHOLAR_KINDS : TRAINING_KINDS;
    const derived = pool.reduce((best, kind) => (statOf(snapshot, kind) > statOf(snapshot, best) ? kind : best), pool[0]);
    const specialty = card.support?.trainingSlotAffinity?.[0] ?? derived;
    const stars = overrides.stars ?? card.stars ?? 0;
    // 突破「其他加成」：初期情誼、擅長科目屬性倍率、TP 加成依星等累計（PROG-2-1164）
    const perks = mentorStarPerks(stars);
    const { familyUid } = snapshot as { familyUid?: string };
    return {
        ...(familyUid ? { familyUid } : {}),
        lineage: { generalId: card.sourceGeneralId, parentUids: [...(card.parentUids ?? [])] },
        id: card.uid,
        name: card.name,
        tpBonus: Math.round(card.ep_snapshot / MENTOR_CARD_EP_PER_TP_POINT) + perks.tpBonusAdd,
        statBonus: { [specialty]: Math.round((statOf(snapshot, specialty) / MENTOR_CARD_STAT_PER_BONUS_POINT) * perks.statBonusMultiplier) },
        specialty,
        stars,
        ...(perks.initialFriendship > 0 ? { friendship: perks.initialFriendship } : {}),
        // 呼叫端明確覆寫時照用；否則卡片爆發率依突破星等成長（PROG-2-1163）
        burstRate: overrides.burstRate ?? burstRateAtStar(card.support?.slotBurstRate ?? MENTOR_CARD_DEFAULT_BURST_RATE, stars),
        ...passiveSavingsOfSupport(card.support, stars),
        familyName: overrides.familyName ?? (card.name ? surnameOf(card.name) : undefined),
        ...(card.support
            ? {
                inspire: {
                    events: inspireEventsFromSupport(card.support),
                    friendshipBonusByStar: card.support.friendshipBonus.map((multiplier) => multiplier - 1),
                },
            }
            : {}),
    };
}

/**
 * 本場培育已觸發靈感的戰法 id（依觸發順序、去重）（PROG-2-1134）
 * 教官系統 §F-3：36 回合內未觸發靈感的戰法不出現在結業點選清單。
 * inspiredKeys 形如 `${mentorId}:${eventId}`，由教官的靈感事件表對回戰法。
 */
export function inspiredTacticIds(session: Pick<NurtureSession, 'mentors' | 'inspiredKeys'> | null | undefined): string[] {
    const keys = session?.inspiredKeys ?? [];
    const out: string[] = [];
    for (const key of keys) {
        for (const mentor of session?.mentors ?? []) {
            const prefix = `${mentor.id}:`;
            if (!key.startsWith(prefix)) continue;
            const event = mentor.inspire?.events.find((e) => e.eventId === key.slice(prefix.length));
            if (event && !out.includes(event.tacticId)) out.push(event.tacticId);
        }
    }
    return out;
}
