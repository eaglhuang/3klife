// @spec-source → 學府夏訓提案（畫面稿 71-summer-camp，12/09 提案；係數為建議值，待 PM 校準）
/**
 * AcademySummerCamp — 夏訓（避暑講學）純邏輯（不依賴 cc）。
 *
 * - 夏訓選一個方針（文院／武館／遊學／均衡），連練固定回合數，期間每回合固定修習。
 * - 方針決定每回合偏重哪幾科：主修屬性乘 focusPct、其餘屬性乘 otherPct（百分比整數）。
 * - 精力：每回合消耗 energyCostPerTurn；開始前需保證精力扣完後不低於 energyFloor。
 *
 * 數值全部在 assets/resources/data/academy-summer-camp.json，這裡只做讀取與判定。
 * 尚未接入 AcademyTrainingEngine、AcademyFlowController 或畫面；接點見任務卡。
 */
import summerCampJson from '../../../../resources/data/academy-summer-camp.json';
import type { AcademyStatKey } from './AcademyTypes';

/** 夏訓方針 id（對應 JSON policies 的 key，順序即畫面順序）。 */
export type AcademySummerCampPolicy = 'WEN' | 'WU' | 'YOUXUE' | 'BALANCED';

export const ACADEMY_SUMMER_CAMP_POLICIES: readonly AcademySummerCampPolicy[] = ['WEN', 'WU', 'YOUXUE', 'BALANCED'];

export interface AcademySummerCampPolicyRule {
    readonly label: string;
    readonly description: string;
    /** 主修屬性 → 效果倍率（百分比整數，150 = ×1.5） */
    readonly focusPct: Partial<Record<AcademyStatKey, number>>;
    /** 非主修屬性的倍率（百分比整數） */
    readonly otherPct: number;
    /** 本次夏訓附帶的出遊事件次數 */
    readonly outingEvents: number;
}

export interface AcademySummerCampRules {
    readonly schemaVersion: number;
    /** 夏訓開始的回合（第二學年第 1 回合為第 19 回合）；缺值時 summerCampStartTurn 退回 19 */
    readonly startTurn?: number;
    /** 連練回合數 */
    readonly turns: number;
    /** 每回合精力消耗 */
    readonly energyCostPerTurn: number;
    /** 夏訓全程精力不得低於此值 */
    readonly energyFloor: number;
    readonly policies: Readonly<Record<AcademySummerCampPolicy, AcademySummerCampPolicyRule>>;
}

/** 夏訓進行中的狀態（快照選填欄位 summerCamp 的結構）。 */
export interface AcademySummerCampState {
    readonly policy: AcademySummerCampPolicy;
    /** 已完成的夏訓回合數，0 ～ turns */
    readonly turnsDone: number;
    /** 尚未發生的出遊事件次數 */
    readonly outingEventsLeft: number;
}

const RULES = summerCampJson as unknown as AcademySummerCampRules;

/** 夏訓開始的回合，由 JSON startTurn 讀取；不合法或缺值時為 19。 */
export function summerCampStartTurn(): number {
    const t = RULES.startTurn;
    return typeof t === 'number' && Number.isInteger(t) && t > 0 ? t : 19;
}

/** 夏訓數值（讀自 academy-summer-camp.json）。 */
export function summerCampRules(): Readonly<AcademySummerCampRules> {
    return RULES;
}

export function isAcademySummerCampPolicy(value: unknown): value is AcademySummerCampPolicy {
    return typeof value === 'string' && (ACADEMY_SUMMER_CAMP_POLICIES as readonly string[]).includes(value);
}

/** 某方針對某屬性的效果倍率（百分比整數）。 */
export function summerCampMultiplierPct(policy: AcademySummerCampPolicy, stat: AcademyStatKey): number {
    const rule = RULES.policies[policy];
    return rule.focusPct[stat] ?? rule.otherPct;
}

/** 把基礎收益乘上夏訓倍率，無條件捨去；負數或非有限數視為 0。 */
export function applySummerCampGain(baseGain: number, policy: AcademySummerCampPolicy, stat: AcademyStatKey): number {
    if (!Number.isFinite(baseGain) || baseGain <= 0) return 0;
    return Math.floor((baseGain * summerCampMultiplierPct(policy, stat)) / 100);
}

/** 夏訓全程精力消耗總量。 */
export function summerCampTotalEnergyCost(): number {
    return RULES.energyCostPerTurn * RULES.turns;
}

/** 開始夏訓所需最低精力：扣完全程消耗後仍不低於 energyFloor。 */
export function summerCampRequiredEnergy(): number {
    return RULES.energyFloor + summerCampTotalEnergyCost();
}

/** 精力是否足以開始夏訓（不會因夏訓跌破 energyFloor）。 */
export function canStartSummerCamp(energy: number): { ok: boolean; requiredEnergy: number } {
    const requiredEnergy = summerCampRequiredEnergy();
    return { ok: Number.isFinite(energy) && energy >= requiredEnergy, requiredEnergy };
}

/** 選定方針後建立夏訓初始狀態（尚未修習任何回合）。 */
export function startSummerCamp(policy: AcademySummerCampPolicy): AcademySummerCampState {
    return {
        policy,
        turnsDone: 0,
        outingEventsLeft: RULES.policies[policy].outingEvents,
    };
}

export function isSummerCampComplete(state: AcademySummerCampState): boolean {
    return state.turnsDone >= RULES.turns;
}

/** 完成一回合夏訓；已完成則原樣回傳，不會超過回合數。 */
export function recordSummerCampTurn(state: AcademySummerCampState): AcademySummerCampState {
    if (isSummerCampComplete(state)) return state;
    return { ...state, turnsDone: state.turnsDone + 1 };
}

/**
 * 讀取快照的 summerCamp 欄位。缺值、型別不符或方針不認得都回 null（舊存檔相容：視為沒有夏訓）。
 * 數字欄位會夾在合法範圍內。
 */
export function readSummerCampState(raw: unknown): AcademySummerCampState | null {
    const r = raw as { policy?: unknown; turnsDone?: unknown; outingEventsLeft?: unknown } | null | undefined;
    if (!r || typeof r !== 'object' || !isAcademySummerCampPolicy(r.policy)) return null;
    const rule = RULES.policies[r.policy];
    const turnsDone = typeof r.turnsDone === 'number' && Number.isInteger(r.turnsDone) ? r.turnsDone : 0;
    const outingLeft = typeof r.outingEventsLeft === 'number' && Number.isInteger(r.outingEventsLeft) ? r.outingEventsLeft : rule.outingEvents;
    return {
        policy: r.policy,
        turnsDone: Math.min(RULES.turns, Math.max(0, turnsDone)),
        outingEventsLeft: Math.min(rule.outingEvents, Math.max(0, outingLeft)),
    };
}
