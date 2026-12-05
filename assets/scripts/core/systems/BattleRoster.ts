// @spec-source → 數值系統.md (doc_spec_0016) 精力經濟、武將系統.md (doc_spec_0025) §E #6、培育系統.md (doc_spec_0026) §F-8、MVP遊戲驗證規格書.md (doc_spec_0045) §E
/**
 * BattleRoster — 名冊武將出戰、戰後結算（純邏輯，不依賴 cc）
 *
 * 三段：
 *   1. 資格：checkDeployable()。死亡、退役教官、尚未畢業的子嗣、精力不足、培育中都不能出戰
 *   2. 轉換：buildBattleConfig()。把名冊武將（實力層、因子、戰法）換成戰場用的 GeneralConfig
 *   3. 結算：settleBattle()。精力 -30、戰績與功勳寫回；recoverVitalityOneSeason() 每季回補
 *
 * 全部是純函式，不改傳入物件；GameSession 負責把結果寫回名冊與存檔。
 *
 * Unity 對照：像把玩家的 SaveData 裡的 HeroInstance，轉成戰鬥場景用的 BattleUnitData，
 * 戰鬥結束再用 BattleReport 把結果寫回 HeroInstance（等同 ScriptableObject → Runtime Instance 的來回）。
 */
import { Faction } from '../../shared/CommonEnums';
import { toLibraryTacticId } from './InspiredTacticMap';
import { tacticLoadoutCapacity } from './TacticLoadout';
import type { GeneralConfig, GeneralGeneConfig, GeneralStatsConfig, GeneralTacticSlotConfig } from '../models/GeneralUnit';
import { CHILD_STATUS_MYSTERY } from './BreedingSystem';
import { GENERAL_STATUS_DEAD } from './GeneralAging';
import { baseVitalityMaxOf } from './VitalityCap';
import { peakStatMultiplier, type PeakCurveSubject } from './PeakCurve';
import type { NurtureRating } from './NurtureSystem';
import { EMPTY_PERFORMANCE, guardianPowerOf, newlyReachedMilestones, type BattlePerformance } from './BattleRecordStats';
import { isTrialMercenary } from './PrisonerOfWar';
import { accumulateSeasonBattle, rolloverSeason, type SeasonStats } from './BattleSeasonStats';
import { careerEpGain, withCareerEp } from './CareerEp';

// ── 常數（規格有的標出處；沒有的標「暫定」）────────────────────────────────

/** 戰鬥消耗精力：數值系統「戰鬥 -30」 */
export const BATTLE_VITALITY_COST = 30;
/** 出戰最低精力：至少要付得起戰鬥消耗（暫定，規格未寫門檻） */
export const BATTLE_MIN_VITALITY = BATTLE_VITALITY_COST;
/** 每季自然回補（占精力上限比例）：數值系統「出征 +25%、待命 +50%」 */
/** Q17 採數值系統 Q45 裁決：自然／出征回補 10%、待命 30%，取代舊表 25%／50%。 */
export const VITALITY_RECOVER_DEPLOYED = 0.1;
export const VITALITY_RECOVER_STANDBY = 0.3;

/**
 * 戰場數值 = 實力層 ÷ 17（PM 數值裁定，PROG-2-10681）。
 * 新刻度實力 = clamp(資質×17＋增益, 資質×17, 資質×20)，故戰場值落在 [資質, 資質×20÷17]；保底（資質×17）換成戰場值正好是資質。
 * 前置條件：傳入的實力層必須已是新刻度（prowessScaleVersion ≥ 2，由 PROG-2-10772 的存檔遷移與結業寫入保證）；本函式不檢查刻度。
 */
export const PROWESS_PER_BATTLE_STAT = 17;
/** 戰場血量 = 400 + 武力×3 + 統率×4，讓武力 90 / 統率 85 約等於內建張飛的 1000（暫定） */
export const BATTLE_HP_BASE = 400;
export const BATTLE_HP_PER_STR = 3;
export const BATTLE_HP_PER_LEA = 4;
/** 疲勞：精力比例低於一半時血量打折，最低 ×0.7（暫定） */
export const FATIGUE_THRESHOLD = 0.5;
export const FATIGUE_MIN_HP_FACTOR = 0.7;
/** 每顆已解鎖因子星等 +1% 攻擊加成、上限 +25%；每個負面因子 -2%（暫定） */
export const FACTOR_ATTACK_BONUS_PER_STAR = 0.01;
export const FACTOR_ATTACK_BONUS_CAP = 0.25;
export const NEGATIVE_FACTOR_ATTACK_PENALTY = 0.02;
/** 畢業評級加成：S/A/B/C 對應額外攻擊加成（暫定） */
export const RATING_ATTACK_BONUS: Record<NurtureRating, number> = { S: 0.1, A: 0.06, B: 0.03, C: 0 };
/** 戰場最多帶幾個天賦戰法槽 */
export const BATTLE_TACTIC_SLOT_LIMIT = 4;
/** 功勳：勝 10 / 平 5 / 敗 3（暫定） */
export const BATTLE_MERIT: Record<'win' | 'draw' | 'loss', number> = { win: 10, draw: 5, loss: 3 };

// ── 型別 ───────────────────────────────────────────────────────────────────

/** 戰場結果；與 battle/BattleTypes 的 BattleResult 同形（core 不得 import battle，所以這裡獨立宣告） */
export type BattleResult = 'player-win' | 'enemy-win' | 'draw' | 'ongoing';

export interface BattleRecord {
    wins: number;
    losses: number;
    draws: number;
    /** 累計功勳 */
    merit: number;
    lastBattleSeason?: number;
    /** 以下為武將戰績系統欄位（PROG-2-0072）；舊存檔沒有，讀到時當 0 */
    kills?: number;
    totalDamage?: number;
    /** 守護力 = 承受傷害 + 治療量 */
    guardianPower?: number;
    /** 已達成的里程碑 id（百人斬、不敗神話……） */
    milestones?: string[];
    /** 本賽季戰績（PROG-2-0950）；舊存檔沒有，讀到時視為無 */
    season?: SeasonStats;
    /** 已結束賽季的戰績歸檔（賽季切換時由上一季收入，供賽季結算讀取；舊存檔沒有） */
    seasonHistory?: SeasonStats[];
}

/** 戰場整合會讀寫的名冊欄位；比照 BreedingGeneral 以延伸型別承載 */
export type BattleRosterGeneral = GeneralConfig & {
    isMentorCard?: boolean;
    fate?: unknown;
    graduationRating?: NurtureRating;
    prowess?: Partial<Record<'str' | 'int' | 'lea' | 'pol' | 'cha', number>>;
    negativeFactors?: string[];
    battleRecord?: BattleRecord;
    /** 試用傭兵旗標（MERC-06）；與 PrisonerOfWar.isTrialMercenary 讀取的欄位一致 */
    isMercenary?: boolean;
    templateFlag?: string;
    /** 最後一次出戰的季度，供每季回補分辨「出征 / 待命」 */
    lastDeployedSeason?: number;
};

export type DeployBlockReason =
    | 'dead'
    | 'retired-mentor'
    | 'not-graduated'
    | 'low-vitality'
    | 'in-nurture'
    /** 正在出大廳任務（PROG-2-9130）：任務結算前不能出征 */
    | 'on-hall-mission'
    /** 被敵國關押（PROG-2-9140）：關押期間不能出戰、不能派任務 */
    | 'captive'
    /** 被人員占用矩陣擋出征（學府修業、教官指派、哺乳、待產；PROG-2-9482） */
    | 'occupied';

export interface DeployCheck {
    eligible: boolean;
    reasons: DeployBlockReason[];
}

export interface DeployOptions {
    /** 正在培育中的子嗣 id（培育期間不能出戰） */
    nurturingIds?: readonly string[];
    /** 正在出大廳任務的武將 id（PROG-2-9130） */
    busyIds?: readonly string[];
    /** 依占用矩陣不可出征（sortie）的武將 id；由宿主用 checkAssign 算好傳入 */
    occupiedIds?: readonly string[];
}

// ── 資格 ───────────────────────────────────────────────────────────────────

function vitalityOf(general: BattleRosterGeneral): number {
    return general.vitality ?? general.maxVitality ?? baseVitalityMaxOf(general.gender);
}

function maxVitalityOf(general: BattleRosterGeneral): number {
    return general.maxVitality ?? general.vitality ?? baseVitalityMaxOf(general.gender);
}

/** 子嗣（有開獎 / 宿命痕跡）必須畢業才能出戰；抽卡來的成年武將沒有這些痕跡，直接可用 */
function isUngraduatedOffspring(general: BattleRosterGeneral): boolean {
    if (general.graduationRating) return false;
    return Boolean(general.fate) || general.status === CHILD_STATUS_MYSTERY || (general.hiddenFlags ?? []).includes('mystery-phase');
}

export function checkDeployable(general: GeneralConfig, options: DeployOptions = {}): DeployCheck {
    const g = general as BattleRosterGeneral;
    const reasons: DeployBlockReason[] = [];
    if (g.status === GENERAL_STATUS_DEAD) reasons.push('dead');
    if (g.captivity) reasons.push('captive');
    if (g.isMentorCard) reasons.push('retired-mentor');
    if (isUngraduatedOffspring(g)) reasons.push('not-graduated');
    if (vitalityOf(g) < BATTLE_MIN_VITALITY) reasons.push('low-vitality');
    if (options.nurturingIds?.includes(g.id)) reasons.push('in-nurture');
    if (options.busyIds?.includes(g.id)) reasons.push('on-hall-mission');
    if (options.occupiedIds?.includes(g.id)) reasons.push('occupied');
    return { eligible: reasons.length === 0, reasons };
}

export function listDeployable(roster: readonly GeneralConfig[], options: DeployOptions = {}): GeneralConfig[] {
    return roster.filter((general) => checkDeployable(general, options).eligible);
}

// ── 名冊 → 戰場 ────────────────────────────────────────────────────────────

const BATTLE_STAT_KEYS = ['str', 'int', 'lea', 'pol', 'cha'] as const;

/** 實力層來源：① dualLayerStats[key].prowess（學府結業寫入）→ ② 頂層 prowess（培育結業）→ ③ undefined（卡面數值）。 */
function prowessSourceOf(general: BattleRosterGeneral, key: (typeof BATTLE_STAT_KEYS)[number]): number | undefined {
    // 不走 displayProwessOf 的「頂層 fallback」：已評級但沒有實力層的舊存檔，頂層是卡面數值，不能當實力層 ÷ 2 進戰場。
    const layeredProwess = general.dualLayerStats?.[key]?.prowess;
    if (typeof layeredProwess === 'number') return layeredProwess;
    const topProwess = general.prowess?.[key];
    return typeof topProwess === 'number' ? topProwess : undefined;
}

/** 是否有實力層（任一屬性）；有實力層的武將血量由武力統率推算，沒有則沿用卡面血量。 */
function hasProwessLayer(general: BattleRosterGeneral): boolean {
    return BATTLE_STAT_KEYS.some((key) => prowessSourceOf(general, key) !== undefined);
}

function battleStat(
    general: BattleRosterGeneral,
    key: (typeof BATTLE_STAT_KEYS)[number],
    multiplier: number = peakStatMultiplier(general as unknown as PeakCurveSubject, key),
): number {
    // 實力來源順序同 prowessSourceOf：dualLayerStats（學府）→ 頂層 prowess（培育）→ 卡面數值。
    const prowess = prowessSourceOf(general, key);
    if (typeof prowess === 'number') {
        return Math.round((prowess / PROWESS_PER_BATTLE_STAT) * multiplier);
    }
    // 沒有實力層（抽卡來的成年武將）直接用卡面數值
    const direct = general[key] ?? general.stats?.[key as keyof GeneralStatsConfig];
    return typeof direct === 'number' ? direct : 0;
}

/** 戰場智力（與 buildBattleConfig 一致）：有實力層時取實力層，否則取卡面數值。戰法槽位與學戰法都用此值。 */
export function battleIntelligenceOf(general: GeneralConfig): number {
    // 戰法槽位不吃巔峰曲線，免得變老後已學的戰法被擠掉
    return battleStat(general as BattleRosterGeneral, 'int', 1);
}

function unlockedFactors(general: BattleRosterGeneral): GeneralGeneConfig[] {
    return (general.genes ?? []).filter((gene) => gene.isLocked !== true);
}

/** 因子星等合計 → 攻擊加成；加上畢業評級加成，扣負面因子 */
export function computeAttackBonus(general: GeneralConfig): number {
    const g = general as BattleRosterGeneral;
    const stars = unlockedFactors(g).reduce((sum, gene) => sum + Math.max(0, gene.level ?? 0), 0);
    const factorBonus = Math.min(FACTOR_ATTACK_BONUS_CAP, stars * FACTOR_ATTACK_BONUS_PER_STAR);
    const ratingBonus = g.graduationRating ? RATING_ATTACK_BONUS[g.graduationRating] : 0;
    const penalty = (g.negativeFactors?.length ?? 0) * NEGATIVE_FACTOR_ATTACK_PENALTY;
    const total = (g.attackBonus ?? 0) + factorBonus + ratingBonus - penalty;
    return Math.round(Math.max(0, total) * 1000) / 1000;
}

/** 通用計謀（PROG-2-10107，總PM 11/27 裁決）：玩家方主將一律補一招加速（15 TP、無條件、全體友軍），不佔智力槽位上限 */
export const COMMON_TACTIC_ID = 'tactic-insp-haste';

function withCommonTactic(slots: GeneralTacticSlotConfig[]): GeneralTacticSlotConfig[] {
    if (slots.some((slot) => slot.tacticId === COMMON_TACTIC_ID)) return slots;
    return [...slots, { slotId: 'slot-common', tacticId: COMMON_TACTIC_ID, source: 'inborn', notes: '通用計謀' }];
}

/**
 * 主將實際帶上戰場的智力槽（不含通用計謀）——戰場組隊與偵察面板「幫我換上」預覽共用這一個算法。
 * 通用計謀不佔智力槽，所以要先濾掉再依智力上限截槽；否則存檔把它排在前面時會吃掉一格，預覽與戰場就對不上。
 */
export function battleIntelligenceSlotsOf(general: BattleRosterGeneral): GeneralTacticSlotConfig[] {
    // 槽位上限依戰場智力（規格 §F-7），並不超過全域上限
    const capacity = Math.min(tacticLoadoutCapacity(battleIntelligenceOf(general)), BATTLE_TACTIC_SLOT_LIMIT);
    const explicit = (general.tacticSlots ?? []).filter((slot) => slot.tacticId !== COMMON_TACTIC_ID);
    if (explicit.length > 0) {
        return explicit.slice(0, capacity).map((slot) => ({ ...slot }));
    }
    // 靈感戰法（規格 TAC_* id）轉成戰法庫 id 才查得到戰場技能；多招對到同一招只佔一槽（PROG-2-1135）
    const learned = Array.from(new Set((general.learnedTactics ?? []).map(toLibraryTacticId))).slice(0, capacity);
    return learned.map((tacticId, index) => ({ slotId: `slot-${index + 1}`, tacticId, source: 'learned' as GeneralTacticSlotConfig['source'] }));
}

function buildTacticSlots(general: BattleRosterGeneral): GeneralTacticSlotConfig[] {
    const common = (general.tacticSlots ?? []).filter((slot) => slot.tacticId === COMMON_TACTIC_ID).slice(0, 1).map((slot) => ({ ...slot }));
    return [...battleIntelligenceSlotsOf(general), ...common];
}

function fatigueHpFactor(general: BattleRosterGeneral): number {
    const ratio = vitalityOf(general) / Math.max(1, maxVitalityOf(general));
    if (ratio >= FATIGUE_THRESHOLD) return 1;
    return Math.max(FATIGUE_MIN_HP_FACTOR, FATIGUE_MIN_HP_FACTOR + (1 - FATIGUE_MIN_HP_FACTOR) * (ratio / FATIGUE_THRESHOLD));
}

/**
 * 名冊武將 → 戰場用 GeneralConfig。
 * 不檢查資格（由呼叫端先 checkDeployable）；戰場數值取實力層，血量由武力 / 統率推算並受疲勞影響。
 */
export function buildBattleConfig(general: GeneralConfig, faction: GeneralConfig['faction']): GeneralConfig {
    const g = general as BattleRosterGeneral;
    const str = battleStat(g, 'str');
    const intel = battleStat(g, 'int');
    const lea = battleStat(g, 'lea');
    const pol = battleStat(g, 'pol');
    const cha = battleStat(g, 'cha');
    const luk = g.luk ?? g.stats?.luk ?? 0;
    const hp = Math.round((BATTLE_HP_BASE + str * BATTLE_HP_PER_STR + lea * BATTLE_HP_PER_LEA) * fatigueHpFactor(g));
    // 卡面血量同樣吃疲勞折扣，推算與卡面都用同一係數比較
    const cardHp = g.hp > 0 ? Math.round(g.hp * fatigueHpFactor(g)) : undefined;
    // 有實力層：推算血量與卡面血量取較高（保底，PM 裁定）；沒有實力層（抽卡來的成年武將、舊存檔）沿用卡面血量
    const battleHp = hasProwessLayer(g) ? Math.max(hp, cardHp ?? 0) : (cardHp ?? hp);
    return {
        ...g,
        faction,
        hp: battleHp,
        str, int: intel, lea, pol, cha, luk,
        attackBonus: computeAttackBonus(g),
        tacticSlots: faction === Faction.Player ? withCommonTactic(buildTacticSlots(g)) : buildTacticSlots(g),
        // 名冊沒存精力欄位時用性別預設（男 120／女 100）；戰場端不能自己猜 100，否則閘門與戰後結算基準會偏離名冊
        vitality: vitalityOf(g),
        maxVitality: maxVitalityOf(g),
    };
}

// ── 結算 ───────────────────────────────────────────────────────────────────

export type BattleOutcome = 'win' | 'loss' | 'draw';

/** 戰場結果換成出戰方視角；ongoing 不結算 */
export function outcomeOf(result: BattleResult): BattleOutcome | null {
    if (result === 'player-win') return 'win';
    if (result === 'enemy-win') return 'loss';
    if (result === 'draw') return 'draw';
    return null;
}

export interface BattleSettlementEntry {
    generalId: string;
    outcome: BattleOutcome;
    vitalityBefore: number;
    vitalityAfter: number;
    meritGained: number;
    record: BattleRecord;
    /** 本場表現（沒有提供時為 undefined） */
    performance?: BattlePerformance;
    /** 本場新達成的里程碑 id */
    newMilestones: string[];
    /** 本場實得 EP（達上限或沒有 EP 資料時為 0） */
    epGained: number;
    /** 結算後的 EP；沒有 EP 資料時為 undefined */
    epAfter?: number;
}

export interface BattleSettlement {
    roster: GeneralConfig[];
    entries: BattleSettlementEntry[];
    /** 要求結算但名冊裡找不到（例如內建 demo 武將）的 id，不報錯、單純略過 */
    skippedIds: string[];
}

export interface SettleBattleRequest {
    deployedIds: readonly string[];
    result: BattleResult;
    season?: number;
    /** PvP 賽季 ID；有提供時把本場寫入出戰武將的賽季戰績（PROG-2-0950） */
    seasonId?: string;
    /** 各出戰武將本場表現（擊殺 / 傷害 / 承傷 / 治療）；沒有的武將只記勝敗 */
    performance?: Readonly<Record<string, BattlePerformance>>;
    /** 戰鬥結束時各武將的精力（已扣奧義成本）；有提供時以此為基準再扣 BATTLE_VITALITY_COST，沒有則用名冊值 */
    vitalityAfterBattle?: Readonly<Record<string, number>>;
}

/** 戰後結算：出戰武將扣精力、記戰績與功勳；result 為 ongoing 時原樣回傳 */
export function settleBattle(roster: readonly GeneralConfig[], request: SettleBattleRequest): BattleSettlement {
    const outcome = outcomeOf(request.result);
    if (!outcome) {
        return { roster: roster.map((general) => ({ ...general })), entries: [], skippedIds: [] };
    }
    const ids = new Set(request.deployedIds);
    const found = new Set<string>();
    const entries: BattleSettlementEntry[] = [];
    const next = roster.map((general) => {
        if (!ids.has(general.id)) return { ...general };
        found.add(general.id);
        // 試用傭兵（MERC-06）：出戰不計精力、戰績、功勳，名冊原樣保留
        if (isTrialMercenary(general)) return { ...general };
        const g = general as BattleRosterGeneral;
        const before = request.vitalityAfterBattle?.[g.id] ?? vitalityOf(g);
        const after = Math.max(0, before - BATTLE_VITALITY_COST);
        const previous = g.battleRecord ?? { wins: 0, losses: 0, draws: 0, merit: 0 };
        const merit = BATTLE_MERIT[outcome];
        const performance = request.performance?.[g.id];
        const record: BattleRecord = {
            ...previous,
            wins: previous.wins + (outcome === 'win' ? 1 : 0),
            losses: previous.losses + (outcome === 'loss' ? 1 : 0),
            draws: previous.draws + (outcome === 'draw' ? 1 : 0),
            merit: previous.merit + merit,
            lastBattleSeason: request.season ?? previous.lastBattleSeason,
            kills: (previous.kills ?? 0) + (performance?.kills ?? 0),
            totalDamage: (previous.totalDamage ?? 0) + (performance?.damageDealt ?? 0),
            guardianPower: (previous.guardianPower ?? 0) + (performance ? guardianPowerOf(performance) : 0),
            milestones: [...(previous.milestones ?? [])],
        };
        if (request.seasonId) {
            // 賽季切換時先把上一季收進歸檔（rolloverSeason 對沒有戰績的上一季不歸檔、同賽季冪等）
            const { archived } = rolloverSeason(previous.season, request.seasonId);
            if (archived) record.seasonHistory = [...(previous.seasonHistory ?? []), archived];
            record.season = accumulateSeasonBattle(previous.season, request.seasonId, outcome, performance ?? EMPTY_PERFORMANCE);
        }
        const newMilestones = newlyReachedMilestones(record);
        record.milestones = [...(record.milestones ?? []), ...newMilestones];
        const career = withCareerEp(g, careerEpGain(outcome, newMilestones.length));
        entries.push({ generalId: g.id, outcome, vitalityBefore: before, vitalityAfter: after, meritGained: merit, record, performance, newMilestones, epGained: career.gained, epAfter: career.general.ep });
        const updated: BattleRosterGeneral = {
            ...career.general,
            vitality: after,
            maxVitality: maxVitalityOf(g),
            battleRecord: record,
            lastDeployedSeason: request.season ?? g.lastDeployedSeason,
        };
        return updated;
    });
    return { roster: next, entries, skippedIds: Array.from(ids).filter((id) => !found.has(id)) };
}

// ── 每季精力回補 ───────────────────────────────────────────────────────────

/**
 * 每季自然回補：本季出過戰的 +10%、其餘（待命）+30%（皆為精力上限的比例），不超過上限。
 * 死亡武將不回補。endedSeason 是「剛結束的那一季」的累計序號（與 recordBattle 記下的季度同一把尺）。
 * multiplier 乘在回補量上（月卡 ×1.2，VIT-08）；預設 1。
 */
export function recoverVitalityOneSeason(roster: readonly GeneralConfig[], endedSeason: number, multiplier = 1): GeneralConfig[] {
    return roster.map((general) => {
        const g = general as BattleRosterGeneral;
        if (g.status === GENERAL_STATUS_DEAD) return { ...g };
        const max = maxVitalityOf(g);
        const current = vitalityOf(g);
        if (current >= max) return { ...g };
        const deployed = g.lastDeployedSeason !== undefined && g.lastDeployedSeason >= endedSeason;
        const rate = deployed ? VITALITY_RECOVER_DEPLOYED : VITALITY_RECOVER_STANDBY;
        return { ...g, vitality: Math.min(max, Math.round(current + max * rate * multiplier)), maxVitality: max };
    });
}
