// @spec-source → 女神祈禱規則建議（flowC，12/09）；所有係數為建議值，待 PM 校準，放在 academy-goddess-prayer.json
/**
 * AcademyGoddessPrayer — 學年交界的「女神祈禱」爆發素質結算（純邏輯，不依賴 cc，不做畫面）。
 *
 * 給定本年訓練次數、彩圈次數、教官羈絆、心情與目前五維，算出：
 * 主祈願、各維爆發量（分三波：訓練功底／加師恩／主祈願與壓縮）、補到 500 為止的實際增量、
 * 溢出轉學識點、小成就。結果可存進快照（goddessPrayer，選填），演出只讀結果、不重算。
 *
 * 公式（每維各算一次）：
 *   第一波 = round(基礎 × 彩圈倍率 × 心情倍率)，基礎 = 3 + 0.5 × 本年訓練次數
 *   第二波 = 第一波 + round(師恩)，師恩只計羈絆 ≥ 30，專長維 6／其他維 1.5（每 100 羈絆），每維上限 20
 *   第三波 = round(第二波 × 主祈願倍率 × 壓縮倍率)，再套單次保險上限
 *
 * 全部函式為純函式，不修改傳入物件。Unity 對照：像一個無狀態的 static 計算類 + ScriptableObject 設定表。
 */
import prayerJson from '../../../../resources/data/academy-goddess-prayer.json';
import { ACADEMY_STAT_KEYS, ACADEMY_STAT_TOTAL_CAP, academyStatTotal, clampAcademyStats, type AcademyStateSnapshot, type AcademyStatKey, type AcademyStats } from './AcademyTypes';
import { earnSnapshotKnowledge } from './AcademyKnowledgeLedger';

/** 設定表型別（對應 academy-goddess-prayer.json） */
export interface AcademyGoddessPrayerConfig {
    schemaVersion: number;
    skipFinalYear: boolean;
    allowTokenOverride: boolean;
    statCap: number;
    baseFlat: number;
    basePerTrain: number;
    ringPerCircle: number;
    ringMaxCircles: number;
    mainStatMul: number;
    moodInitial: number;
    moodTiers: { id: string; label: string; minMood: number; mul: number }[];
    mentor: { minBond: number; specialtyPer100Bond: number; otherPer100Bond: number; capPerStat: number };
    compression: { minCurrent: number; mul: number }[];
    burstCap: { normal: number; main: number };
    overflowToPointsRate: number;
    ringVisualTiers: { minCircles: number; id: string }[];
    achievements: {
        starResonance: { minMainRingCircles: number; nextYearFirstRingBonusPct: number };
        fiveStarChain: { minBurstEachStat: number; allStatBonus: number };
        mentorMountain: { minMentors: number; bondBonus: number };
        crossPass: { thresholds: { value: number; titleId: string; label: string }[] };
        auspicious: { keepMoodTier: boolean };
    };
    /** 祈禱結果文案與小效果（純資料，畫面尚未接線） */
    outcomes?: AcademyPrayerOutcome[];
}

/** 一則祈禱結果：文案 key 走 i18n；心情變化 -6～8、學識點 0～5 */
export interface AcademyPrayerOutcome {
    id: string;
    textKey: string;
    moodDelta: number;
    pointsDelta: number;
}

/** 讀入的設定表（建議值，待 PM 校準） */
export const ACADEMY_GODDESS_PRAYER_CONFIG = prayerJson as unknown as AcademyGoddessPrayerConfig;

/** 可入祈禱結算的一位教官／支援卡 */
export interface AcademyPrayerMentor {
    id?: string;
    /** 羈絆 0～100 */
    bond: number;
    /** 此人的專長維度 */
    specialty: AcademyStatKey;
}

export interface AcademyGoddessPrayerInput {
    /** 第幾學年（1 起算），只記錄，供防重領比對 */
    year: number;
    /** 是否為最後一學年（結業年）。12/09 裁定每年都演：只影響演出文字（結業前夜最後衝刺），不影響是否演；僅當設定 skipFinalYear 為 true 才會略過 */
    isFinalYear?: boolean;
    /** 第 36 回合結束時的五維現值 */
    stats: Readonly<AcademyStats>;
    /** 本年各維訓練次數；缺值視為 0 */
    trainCounts: Partial<Record<AcademyStatKey, number>>;
    /** 本年各維彩圈（友情／羈絆發光訓練）次數；缺值視為 0 */
    ringCounts: Partial<Record<AcademyStatKey, number>>;
    /** 第 36 回合結束時的心情 0～100；缺值用設定初始值 */
    mood?: number;
    mentors: readonly AcademyPrayerMentor[];
    /** 本年是否零失敗訓練（天降祥瑞）；缺值視為 false */
    flawlessYear?: boolean;
    /** 玩家用祈福信物改祈的維度；只有設定 allowTokenOverride 才生效，信物扣除由呼叫端負責 */
    overrideMainStat?: AcademyStatKey;
}

/** 單一維度的結算明細（欄位對應規則建議 §十 perStat） */
export interface AcademyPrayerStatResult {
    stat: AcademyStatKey;
    /** 現值（祈禱前） */
    before: number;
    /** 基礎（3 + 0.5 × 訓練次數，未取整） */
    base: number;
    ringMul: number;
    moodMul: number;
    /** 第一波：round(基礎 × 彩圈倍率 × 心情倍率) */
    wave1: number;
    /** 師恩（已取整、已套每維上限） */
    mentor: number;
    /** 第二波：第一波 + 師恩 */
    wave2: number;
    isMain: boolean;
    compressionMul: number;
    /** 第三波：套主祈願與壓縮、單次保險上限後的爆發量 */
    burst: number;
    /** 實際補到的增量（補到 500 為止） */
    applied: number;
    /** 祈禱後的值 */
    after: number;
    /** 超出 500 而沒補進去的量 */
    overflow: number;
    /** 彩圈視覺階級 id（只影響畫面） */
    ringTier: string;
}

export interface AcademyPrayerAchievement {
    id: 'STAR_RESONANCE' | 'FIVE_STAR_CHAIN' | 'MENTOR_MOUNTAIN' | 'CROSS_PASS' | 'AUSPICIOUS';
    /** 越關才有：越過的門檻與稱號 */
    stat?: AcademyStatKey;
    threshold?: number;
    titleId?: string;
    /** 獎勵（呼叫端套用；沒有的欄位為 0 或 false） */
    reward: {
        allStatBonus?: number;
        bondBonus?: number;
        nextYearFirstRingBonusPct?: number;
        keepMoodTier?: boolean;
        titleId?: string;
    };
}

export interface AcademyGoddessPrayerResult {
    year: number;
    /** 祈禱所屬的新制回合（18、36）；舊三學年制存檔遷移時換算補上，新制缺值＝依 year 推算（PROG-2-11568） */
    turn?: number;
    /** 結業年（演出文字用：結業前夜最後衝刺）；舊紀錄缺值視為 false */
    isFinalYear?: boolean;
    mainStat: AcademyStatKey;
    /** 主祈願是玩家用信物改的 */
    overrideUsed: boolean;
    perStat: Record<AcademyStatKey, AcademyPrayerStatResult>;
    /** 祈禱後五維（只含爆發，不含小成就的全維加成） */
    statsAfter: AcademyStats;
    /** 爆發量合計（第三波，含溢出部分） */
    totalBurst: number;
    /** 實際補進去的合計 */
    totalApplied: number;
    /** 溢出總量與轉成的學識點 */
    overflowTotal: number;
    overflowPoints: number;
    achievements: AcademyPrayerAchievement[];
    /** 心情倍率所屬分段 id */
    moodTierId: string;
}

/** 快照裡的祈禱紀錄（選填欄位 goddessPrayer 的型別） */
export interface AcademyGoddessPrayerState {
    results: AcademyGoddessPrayerResult[];
}

/** 浮點進位保護：x.5 附近不因二進位誤差而偏一 */
function roundHalfUp(x: number): number {
    return Math.round(x + 1e-9);
}

function countOf(map: Partial<Record<AcademyStatKey, number>>, key: AcademyStatKey): number {
    const v = map[key];
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function clampMoodValue(mood: number | undefined, cfg: AcademyGoddessPrayerConfig): number {
    if (typeof mood !== 'number' || !Number.isFinite(mood)) return cfg.moodInitial;
    return Math.max(0, Math.min(100, Math.floor(mood)));
}

function moodTier(mood: number, cfg: AcademyGoddessPrayerConfig): { id: string; mul: number } {
    const tiers = [...cfg.moodTiers].sort((a, b) => b.minMood - a.minMood);
    return tiers.find((t) => mood >= t.minMood) ?? tiers[tiers.length - 1];
}

function compressionMul(current: number, cfg: AcademyGoddessPrayerConfig): number {
    const rows = [...cfg.compression].sort((a, b) => b.minCurrent - a.minCurrent);
    return (rows.find((r) => current >= r.minCurrent) ?? rows[rows.length - 1]).mul;
}

function ringTierId(circles: number, cfg: AcademyGoddessPrayerConfig): string {
    const rows = [...cfg.ringVisualTiers].sort((a, b) => b.minCircles - a.minCircles);
    return (rows.find((r) => circles >= r.minCircles) ?? rows[rows.length - 1]).id;
}

/** 是否要演女神祈禱：預設每年都演；只有設定 skipFinalYear=true 時結業年不演（12/09 起預設 false） */
export function shouldPlayGoddessPrayer(isFinalYear: boolean | undefined, cfg: AcademyGoddessPrayerConfig = ACADEMY_GODDESS_PRAYER_CONFIG): boolean {
    return !(cfg.skipFinalYear && isFinalYear === true);
}

/**
 * 決定自動主祈願：訓練次數最多；平手彩圈次數多者；再平手現值較低者（補短）；最後依五維固定順序。
 */
export function pickAutoMainStat(input: Pick<AcademyGoddessPrayerInput, 'stats' | 'trainCounts' | 'ringCounts'>): AcademyStatKey {
    let best: AcademyStatKey = ACADEMY_STAT_KEYS[0];
    for (const key of ACADEMY_STAT_KEYS) {
        if (key === best) continue;
        const tA = countOf(input.trainCounts, key);
        const tB = countOf(input.trainCounts, best);
        if (tA !== tB) { if (tA > tB) best = key; continue; }
        const rA = countOf(input.ringCounts, key);
        const rB = countOf(input.ringCounts, best);
        if (rA !== rB) { if (rA > rB) best = key; continue; }
        if (input.stats[key] < input.stats[best]) best = key;
    }
    return best;
}

/** 某一維的師恩（取整、套每維上限）：羈絆低於門檻的人不計 */
export function mentorBlessing(mentors: readonly AcademyPrayerMentor[], stat: AcademyStatKey, cfg: AcademyGoddessPrayerConfig = ACADEMY_GODDESS_PRAYER_CONFIG): number {
    let sum = 0;
    for (const m of mentors) {
        if (!(m.bond >= cfg.mentor.minBond)) continue;
        const bond = Math.min(100, m.bond);
        sum += (bond / 100) * (m.specialty === stat ? cfg.mentor.specialtyPer100Bond : cfg.mentor.otherPer100Bond);
    }
    return Math.min(cfg.mentor.capPerStat, roundHalfUp(sum));
}

/**
 * 結算女神祈禱。最後一學年（且設定不演）回傳 null；演出只讀這份結果，不再重算。
 */
export function computeGoddessPrayer(input: AcademyGoddessPrayerInput, cfg: AcademyGoddessPrayerConfig = ACADEMY_GODDESS_PRAYER_CONFIG): AcademyGoddessPrayerResult | null {
    if (!shouldPlayGoddessPrayer(input.isFinalYear, cfg)) return null;

    const mood = clampMoodValue(input.mood, cfg);
    const tier = moodTier(mood, cfg);
    const overrideUsed = cfg.allowTokenOverride && input.overrideMainStat !== undefined && ACADEMY_STAT_KEYS.includes(input.overrideMainStat);
    const mainStat = overrideUsed ? (input.overrideMainStat as AcademyStatKey) : pickAutoMainStat(input);

    const perStat = {} as Record<AcademyStatKey, AcademyPrayerStatResult>;
    const statsAfter = {} as AcademyStats;
    let totalBurst = 0;
    let totalApplied = 0;
    let overflowTotal = 0;

    for (const stat of ACADEMY_STAT_KEYS) {
        const before = Math.max(0, Math.min(cfg.statCap, Math.floor(input.stats[stat] ?? 0)));
        const trains = countOf(input.trainCounts, stat);
        const circles = Math.min(countOf(input.ringCounts, stat), cfg.ringMaxCircles);
        const base = cfg.baseFlat + cfg.basePerTrain * trains;
        const ringMul = 1 + cfg.ringPerCircle * circles;
        const wave1 = roundHalfUp(base * ringMul * tier.mul);
        const mentor = mentorBlessing(input.mentors, stat, cfg);
        const wave2 = wave1 + mentor;
        const isMain = stat === mainStat;
        const comp = compressionMul(before, cfg);
        const cap = isMain ? cfg.burstCap.main : cfg.burstCap.normal;
        const burst = Math.min(cap, roundHalfUp(wave2 * (isMain ? cfg.mainStatMul : 1) * comp));
        const applied = Math.max(0, Math.min(burst, cfg.statCap - before));
        const overflow = burst - applied;
        perStat[stat] = {
            stat, before, base, ringMul, moodMul: tier.mul, wave1, mentor, wave2, isMain,
            compressionMul: comp, burst, applied, after: before + applied, overflow,
            ringTier: ringTierId(circles, cfg),
        };
        statsAfter[stat] = before + applied;
        totalBurst += burst;
        totalApplied += applied;
        overflowTotal += overflow;
    }

    const result: AcademyGoddessPrayerResult = {
        year: input.year, ...(input.isFinalYear === true ? { isFinalYear: true } : {}), mainStat, overrideUsed, perStat, statsAfter,
        totalBurst, totalApplied, overflowTotal,
        overflowPoints: Math.floor(overflowTotal * cfg.overflowToPointsRate + 1e-9),
        achievements: [],
        moodTierId: tier.id,
    };
    result.achievements = computeAchievements(input, result, cfg);
    return result;
}

function computeAchievements(input: AcademyGoddessPrayerInput, r: AcademyGoddessPrayerResult, cfg: AcademyGoddessPrayerConfig): AcademyPrayerAchievement[] {
    const a = cfg.achievements;
    const out: AcademyPrayerAchievement[] = [];
    if (Math.min(countOf(input.ringCounts, r.mainStat), cfg.ringMaxCircles) >= a.starResonance.minMainRingCircles) {
        out.push({ id: 'STAR_RESONANCE', reward: { nextYearFirstRingBonusPct: a.starResonance.nextYearFirstRingBonusPct } });
    }
    if (ACADEMY_STAT_KEYS.every((k) => r.perStat[k].burst >= a.fiveStarChain.minBurstEachStat)) {
        out.push({ id: 'FIVE_STAR_CHAIN', reward: { allStatBonus: a.fiveStarChain.allStatBonus } });
    }
    if (input.mentors.filter((m) => m.bond >= cfg.mentor.minBond).length >= a.mentorMountain.minMentors) {
        out.push({ id: 'MENTOR_MOUNTAIN', reward: { bondBonus: a.mentorMountain.bondBonus } });
    }
    for (const stat of ACADEMY_STAT_KEYS) {
        const row = r.perStat[stat];
        for (const t of a.crossPass.thresholds) {
            if (row.before < t.value && row.after >= t.value) {
                out.push({ id: 'CROSS_PASS', stat, threshold: t.value, titleId: t.titleId, reward: { titleId: t.titleId } });
            }
        }
    }
    if (input.flawlessYear === true) {
        out.push({ id: 'AUSPICIOUS', reward: { keepMoodTier: a.auspicious.keepMoodTier } });
    }
    return out;
}

/** 讀快照裡的祈禱紀錄；舊快照沒有此欄位時為空陣列 */
export function readGoddessPrayerResults(snapshot: Pick<AcademyStateSnapshot, 'goddessPrayer'>): readonly AcademyGoddessPrayerResult[] {
    const raw = snapshot.goddessPrayer;
    return raw && Array.isArray(raw.results) ? raw.results : [];
}

/** 該學年是否已結算過（防閃退重進後重算或重領） */
export function hasGoddessPrayerFor(snapshot: Pick<AcademyStateSnapshot, 'goddessPrayer'>, year: number): boolean {
    return readGoddessPrayerResults(snapshot).some((x) => x.year === year);
}

/**
 * 祈禱入帳後的五維：statsAfter 加小成就全維加成，單維補到 500 為止，總量再夾到 2000。
 * 總量夾限的保護規則（12/10 審查）：祈禱是純加成，縮減不得讓任何維度低於祈禱前（perStat.before）；
 * 每次從「本次增量最大」的維度扣 1 點（同量時 ACADEMY_STAT_KEYS 靠後者先扣），直到總量 ≤ 2000。
 * 若連全部增量都扣光仍超標（祈禱前就已超過 2000 的壞檔），才退回 clampAcademyStats 的由後往前扣。
 * 被夾掉的量暫不換學識點（設計裁決待定）。入帳與祈禱畫面共用這一份，結業評級才不會吃到超過上限的五維。
 */
export function prayerCreditedStats(
    result: Pick<AcademyGoddessPrayerResult, 'statsAfter' | 'achievements' | 'perStat'>,
    cfg: AcademyGoddessPrayerConfig = ACADEMY_GODDESS_PRAYER_CONFIG,
): AcademyStats {
    const allBonus = result.achievements.reduce((s, x) => s + (x.reward.allStatBonus ?? 0), 0);
    const out = {} as AcademyStats;
    const floor = {} as AcademyStats;
    for (const k of ACADEMY_STAT_KEYS) {
        out[k] = Math.max(0, Math.min(cfg.statCap, Math.floor(result.statsAfter[k] + allBonus)));
        floor[k] = Math.min(out[k], Math.max(0, Math.floor(result.perStat[k].before)));
    }
    let excess = academyStatTotal(out) - ACADEMY_STAT_TOTAL_CAP;
    while (excess > 0) {
        let pick: AcademyStatKey | null = null;
        let best = 0;
        for (const k of ACADEMY_STAT_KEYS) {
            const gain = out[k] - floor[k];
            if (gain > 0 && gain >= best) { best = gain; pick = k; }
        }
        if (pick === null) break;
        out[pick] -= 1;
        excess -= 1;
    }
    return clampAcademyStats(out);
}

/**
 * 把結果寫進快照（回傳新物件）：五維改為祈禱後值、小成就的全維加成（補到上限為止）、
 * 溢出學識點入帳、結果存進 goddessPrayer。同一學年已存過就原樣回傳，不重複領。
 * 小成就的羈絆／稱號／彩圈加成／心情維持由呼叫端依 achievements 套用。
 */
export function applyGoddessPrayerToSnapshot(
    snapshot: AcademyStateSnapshot,
    result: AcademyGoddessPrayerResult,
    cfg: AcademyGoddessPrayerConfig = ACADEMY_GODDESS_PRAYER_CONFIG,
): AcademyStateSnapshot {
    if (hasGoddessPrayerFor(snapshot, result.year)) return snapshot;
    const stats = prayerCreditedStats(result, cfg);
    const overflow = result.overflowPoints > 0;
    const knowledgeLedger = overflow ? earnSnapshotKnowledge(snapshot, 'course', result.overflowPoints, { refId: 'goddess-prayer' }) : undefined;
    return {
        ...snapshot,
        stats,
        ...(knowledgeLedger ? { knowledgeLedger, academyPointsMigrated: true } : {}),
        goddessPrayer: { results: [...readGoddessPrayerResults(snapshot), result] },
    };
}
