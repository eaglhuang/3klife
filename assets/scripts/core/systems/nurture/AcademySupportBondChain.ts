// @spec-source → 學府缺口稽核 2（academy-depth-audit2-1212）第 1 項「支援卡羈絆等級＋羈絆事件鏈」，PM 已核准
/**
 * AcademySupportBondChain — 支援卡羈絆等級與連續事件鏈（純函式，資料驅動，不依賴 cc，不接畫面）
 *
 * 資料：assets/resources/data/academy-support-bond-chains.json
 * - levelThresholds：羈絆點數 → 等級 1～3。
 * - chains：每張卡一條鏈，第 n 段需要等級 n，且前一段已看過（連續事件，不跳段）。
 * - enabled 預設 false：關閉時一律回傳空結果，呼叫端不用另外判斷。
 *
 * 不修改傳入物件。接線（累積羈絆點數、何時彈事件、存檔欄位）不在本模組，交給流程接線者。
 * Unity 對照：像一份 ScriptableObject 事件表加一個只回傳「該播哪一段」的查詢函式。
 */
import chainJson from '../../../../resources/data/academy-support-bond-chains.json';
import { ACADEMY_STAT_KEYS, type AcademyStatKey, type AcademyStats } from './AcademyTypes';
// 五維上限沿用訓練路徑的同一條規則（單項 ACADEMY_STAT_CAP、總量 ACADEMY_STAT_TOTAL_CAP）
import { addAcademyStatCapped } from './AcademyTrainingEngine';

export interface BondChainStep {
    readonly eventId: string;
    readonly level: number;
    readonly titleKey: string;
    readonly bodyKey: string;
    readonly statGain: Partial<Record<AcademyStatKey, number>>;
    readonly bondGain: number;
}

export interface BondChain {
    readonly cardId: string;
    readonly steps: readonly BondChainStep[];
}

export interface AcademySupportBondConfig {
    readonly enabled: boolean;
    readonly levelThresholds: readonly number[];
    readonly chains: readonly BondChain[];
}

export const ACADEMY_SUPPORT_BOND_CONFIG = chainJson as unknown as AcademySupportBondConfig;

/** 羈絆點數換等級：0 級（未達第一道門檻）到最高級。負數或非有限數視為 0 點。 */
export function bondLevelOf(points: number, config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG): number {
    const p = Number.isFinite(points) ? points : 0;
    let level = 0;
    for (const t of config.levelThresholds) {
        if (p >= t) level += 1;
    }
    return level;
}

/**
 * 回傳該卡現在可以播的下一段事件；沒有就回傳 null。
 * 條件：旗標開啟、該卡有鏈、前一段都已看過（firedEventIds）、羈絆等級夠。已看過的段不會重播。
 */
export function nextBondEvent(
    cardId: string,
    bondPoints: number,
    firedEventIds: readonly string[],
    config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG,
): BondChainStep | null {
    if (!config.enabled) return null;
    const chain = config.chains.find(c => c.cardId === cardId);
    if (!chain) return null;
    const level = bondLevelOf(bondPoints, config);
    for (const step of chain.steps) {
        if (firedEventIds.indexOf(step.eventId) >= 0) continue;
        return step.level <= level ? step : null;
    }
    return null;
}

/**
 * 一次列出一批支援卡各自「現在可以播的下一段」，依輸入卡序，沒有可播的卡不列。
 * bondByCard：卡 id → 羈絆點數。
 */
export function listDueBondEvents(
    cardIds: readonly string[],
    bondByCard: Readonly<Record<string, number>>,
    firedEventIds: readonly string[],
    config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG,
): Array<{ cardId: string; step: BondChainStep }> {
    const out: Array<{ cardId: string; step: BondChainStep }> = [];
    for (const cardId of cardIds) {
        const step = nextBondEvent(cardId, bondByCard[cardId] ?? 0, firedEventIds, config);
        if (step) out.push({ cardId, step });
    }
    return out;
}

/** 已播過的羈絆事件 id 存放位置（gimmickStatePayload 底下的鍵；舊存檔缺值視為空） */
export const SUPPORT_BOND_FIRED_KEY = 'supportBondFired';

/** 接線用的最小快照形狀：只讀屬性、羈絆表與 gimmick payload，不依賴完整快照型別 */
export interface SupportBondSnapshotLike {
    readonly stats: Readonly<Partial<Record<AcademyStatKey, number>>>;
    readonly schoolMentorBond?: Readonly<Record<string, number>>;
    readonly gimmickStatePayload: Readonly<Record<string, unknown>>;
}

/** 本次場上的支援卡：cardId 對應羈絆鏈，bondKey 是它現有羈絆值在 schoolMentorBond 的鍵 */
export interface SupportBondMentor {
    readonly cardId: string;
    readonly bondKey: string;
}

export interface SupportBondSettleResult<T extends SupportBondSnapshotLike> {
    readonly snapshot: T;
    readonly steps: readonly BondChainStep[];
}

/** 支援卡羈絆上限（與課程站好感同一刻度 0～100） */
export const SUPPORT_BOND_MAX = 100;

interface BondSlotLike {
    bond?: unknown;
    readonly [key: string]: unknown;
}

function slotList(payload: Readonly<Record<string, unknown>>, key: 'supportCards' | 'mentors', idField: 'cardId' | 'generalId'): BondSlotLike[] {
    const list = payload[key];
    return Array.isArray(list) ? (list as BondSlotLike[]).filter((c) => !!c && typeof c[idField] === 'string') : [];
}

function finiteBond(v: unknown): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/** 這張卡一起訓練累積羈絆的那一格：站課支援卡（supportCards，cardId）或帶入的教官槽（mentors，generalId＝bondKey） */
function trainingSlotOf(
    payload: { supportCards: BondSlotLike[]; mentors: BondSlotLike[] }, mentor: SupportBondMentor,
): BondSlotLike | undefined {
    return payload.supportCards.find((c) => c.cardId === mentor.cardId) ?? payload.mentors.find((m) => m.generalId === mentor.bondKey);
}

/** 把改過的格子按原順序放回（原陣列裡不合格的項目原樣保留） */
function mergeSlots(original: readonly unknown[], edited: readonly BondSlotLike[], idField: 'cardId' | 'generalId'): unknown[] {
    let i = 0;
    return original.map((item) => {
        const ok = !!item && typeof (item as BondSlotLike)[idField] === 'string';
        return ok && i < edited.length ? edited[i++] : item;
    });
}

/**
 * 這張支援卡目前的羈絆點數：一起訓練累積在課程站那一格（supportCards／mentors 的 bond），
 * 事件另有 schoolMentorBond[bondKey]，取較大者。
 * （PROG-2-12504：原本只讀 schoolMentorBond，一起訓練加的羈絆不會推進事件鏈）
 */
export function supportBondPointsOf(snapshot: SupportBondSnapshotLike, mentor: SupportBondMentor): number {
    const payload = snapshot.gimmickStatePayload;
    const slot = trainingSlotOf({ supportCards: slotList(payload, 'supportCards', 'cardId'), mentors: slotList(payload, 'mentors', 'generalId') }, mentor);
    return Math.max(snapshot.schoolMentorBond?.[mentor.bondKey] ?? 0, finiteBond(slot?.bond));
}

/** 已播事件 id 清單（容錯：非陣列或非字串一律忽略） */
export function firedSupportBondIds(payload: Readonly<Record<string, unknown>>): string[] {
    const raw = payload[SUPPORT_BOND_FIRED_KEY];
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
}

/**
 * 把到期的羈絆事件結算進快照：每張卡每次最多播一段（避免一步內連播）。
 * 有到期事件才回傳新物件（屬性加 statGain、schoolMentorBond 加 bondGain、已播 id 追加）；沒有則原樣回傳同一物件。
 * 不修改傳入物件。
 */
export function settleSupportBondStep<T extends SupportBondSnapshotLike>(
    snapshot: T,
    mentors: readonly SupportBondMentor[],
    config: AcademySupportBondConfig = ACADEMY_SUPPORT_BOND_CONFIG,
): SupportBondSettleResult<T> {
    if (!config.enabled || mentors.length === 0) return { snapshot, steps: [] };
    const bondByCard: Record<string, number> = {};
    for (const m of mentors) bondByCard[m.cardId] = supportBondPointsOf(snapshot, m);
    const fired = firedSupportBondIds(snapshot.gimmickStatePayload);
    const due = listDueBondEvents(mentors.map((m) => m.cardId), bondByCard, fired, config);
    if (due.length === 0) return { snapshot, steps: [] };

    const stats = {} as AcademyStats;
    for (const k of ACADEMY_STAT_KEYS) stats[k] = snapshot.stats[k] ?? 0;
    const bonds: Record<string, number> = { ...(snapshot.schoolMentorBond ?? {}) };
    const payload = snapshot.gimmickStatePayload;
    const slots = {
        supportCards: slotList(payload, 'supportCards', 'cardId').map((c) => ({ ...c })),
        mentors: slotList(payload, 'mentors', 'generalId').map((c) => ({ ...c })),
    };
    let slotsTouched = false;
    const nextFired = [...fired];
    for (const { cardId, step } of due) {
        for (const [k, v] of Object.entries(step.statGain) as Array<[AcademyStatKey, number]>) {
            addAcademyStatCapped(stats, k, v); // 超過單項或總量上限的部分被夾掉（與訓練同規則）
        }
        const mentor = mentors.find((m) => m.cardId === cardId);
        if (mentor && step.bondGain !== 0) {
            const slot = trainingSlotOf(slots, mentor);
            // 帶入的卡：羈絆加在課程站那一格（訓練與彩圈看這格），上限 100；找不到格子才沿用 schoolMentorBond
            if (slot) {
                slot.bond = Math.min(SUPPORT_BOND_MAX, Math.max(finiteBond(slot.bond), bonds[mentor.bondKey] ?? 0) + step.bondGain);
                slotsTouched = true;
            } else bonds[mentor.bondKey] = (bonds[mentor.bondKey] ?? 0) + step.bondGain;
        }
        nextFired.push(step.eventId);
    }
    const snapshotNext = {
        ...snapshot,
        stats,
        schoolMentorBond: bonds,
        gimmickStatePayload: {
            ...snapshot.gimmickStatePayload,
            // 只回寫原本就有的陣列，不新增欄位
            ...(slotsTouched && Array.isArray(payload.supportCards) ? { supportCards: mergeSlots(payload.supportCards, slots.supportCards, 'cardId') } : {}),
            ...(slotsTouched && Array.isArray(payload.mentors) ? { mentors: mergeSlots(payload.mentors, slots.mentors, 'generalId') } : {}),
            [SUPPORT_BOND_FIRED_KEY]: nextFired,
        },
    } as T;
    return { snapshot: snapshotNext, steps: due.map((d) => d.step) };
}
