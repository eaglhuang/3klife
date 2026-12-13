// @spec-source → 家族傳承雙層規格書.md (doc_spec_1495) §13A.1 共鳴率來源（嚴格白名單）、§13A.6 里程碑（PROG-2-10458）
/**
 * SpiritResonanceSource — 生命共鳴率來源白名單結算純邏輯（純邏輯，不依賴 cc）
 *
 * 規則要點：
 * - 只有 R1-G（抽卡類終極覺醒 +20）、R1-C（招降類終極覺醒 +10）、R2（學生終極覺醒時傳承師 +2，每傳承師每一世上限 +4）三種來源。
 * - R1 每一世（generalId＋incarnation）只算一次；reborn 沿用該世原本來源類型。
 * - 共鳴率上限 100，溢出捨棄；只加不減；冪等鍵防止重複結算。
 * - provisional：R2 冪等鍵採「傳承師 id＋傳承師 incarnation＋學生 id」，上限以傳承師那一世計。
 */
import resonanceConfigRaw from '../../../resources/data/spirit-resonance-config.json';

export type ResonanceAcquireOrigin =
    | 'gacha'
    | 'ticket'
    | 'reborn'
    | 'capture'
    | 'born'
    | 'event'
    | 'story'
    | 'activity';

export interface ResonanceSourceConfig {
    id: string;
    enabled: boolean;
    origins?: string[];
    gain: number;
    oncePerIncarnation?: boolean;
    capPerIncarnation?: number;
    note?: string;
}

export interface SpiritResonanceConfig {
    sources: ResonanceSourceConfig[];
    rateCap: number;
    milestones: number[];
}

export interface SpiritResonanceLedger {
    /** generalId → 共鳴率（整數百分比，0～rateCap） */
    readonly rates: Readonly<Record<string, number>>;
    /** 已結算冪等鍵 */
    readonly settledKeys: readonly string[];
    /** `${mentorId}#${mentorIncarnation}` → 該傳承師該世已累計的 R2 增量 */
    readonly mentorGainByLife: Readonly<Record<string, number>>;
}

export interface UltimateAwakeningEvent {
    generalId: string;
    incarnation: number;
    acquireOrigin: ResonanceAcquireOrigin;
    /** acquireOrigin 為 reborn 時，沿用該世原本的來源類型 */
    originalOrigin?: 'gacha' | 'ticket' | 'capture';
    /** 學生的傳承師（有則觸發 R2） */
    mentor?: { generalId: string; incarnation: number };
}

export interface ResonanceGrant {
    sourceId: string;
    targetGeneralId: string;
    key: string;
    requested: number;
    granted: number;
    /** 本次跨過的里程碑（20／40／60／80／100） */
    crossedMilestones: number[];
}

export type ResonanceSkipReason = 'NO_SOURCE' | 'ALREADY_SETTLED' | 'MENTOR_LIFE_CAP';

export interface ResonanceSkip {
    sourceId: string;
    key: string;
    reason: ResonanceSkipReason;
}

export interface ResonanceSettleResult {
    ledger: SpiritResonanceLedger;
    grants: ResonanceGrant[];
    skipped: ResonanceSkip[];
}

export function loadSpiritResonanceConfig(raw: unknown): SpiritResonanceConfig {
    const obj = raw as Partial<SpiritResonanceConfig> | null;
    if (!obj || !Array.isArray(obj.sources) || typeof obj.rateCap !== 'number' || !Array.isArray(obj.milestones)) {
        throw new Error('spirit-resonance-config: sources／rateCap／milestones 欄位缺漏');
    }
    for (const s of obj.sources) {
        if (typeof s.id !== 'string' || typeof s.enabled !== 'boolean' || typeof s.gain !== 'number') {
            throw new Error(`spirit-resonance-config: 來源欄位缺漏 (${String(s?.id)})`);
        }
        if (s.id === 'R2' && typeof s.capPerIncarnation !== 'number') {
            throw new Error('spirit-resonance-config: R2 缺 capPerIncarnation');
        }
    }
    return obj as SpiritResonanceConfig;
}

export function createEmptySpiritResonanceLedger(): SpiritResonanceLedger {
    return { rates: {}, settledKeys: [], mentorGainByLife: {} };
}

/**
 * 結算一次終極覺醒對共鳴率的影響。回傳新的 ledger，不修改傳入物件。
 * - 自身：依來源白名單判定 R1-G／R1-C（reborn 沿用 originalOrigin）。
 * - 傳承師：學生有 mentor 時判定 R2。
 */
export function settleResonanceForUltimate(
    ledger: SpiritResonanceLedger,
    event: UltimateAwakeningEvent,
    config: SpiritResonanceConfig = loadSpiritResonanceConfig(resonanceConfigRaw),
): ResonanceSettleResult {
    const rates: Record<string, number> = { ...ledger.rates };
    const settled = new Set<string>(ledger.settledKeys);
    const mentorGain: Record<string, number> = { ...ledger.mentorGainByLife };
    const grants: ResonanceGrant[] = [];
    const skipped: ResonanceSkip[] = [];

    const applyGain = (targetGeneralId: string, requested: number): { granted: number; crossedMilestones: number[] } => {
        const before = rates[targetGeneralId] ?? 0;
        const after = Math.min(config.rateCap, before + requested);
        rates[targetGeneralId] = after;
        return {
            granted: Math.max(0, after - before),
            crossedMilestones: config.milestones.filter(m => m > before && m <= after),
        };
    };

    // R1：自身來源（抽卡類／招降類），每一世一次
    const origin = event.acquireOrigin === 'reborn' ? event.originalOrigin : event.acquireOrigin;
    const r1 = origin === undefined
        ? undefined
        : config.sources.find(s => s.id !== 'R2' && s.enabled && (s.origins ?? []).includes(origin));
    if (!r1) {
        skipped.push({ sourceId: 'R1', key: `R1:${event.generalId}#${event.incarnation}`, reason: 'NO_SOURCE' });
    } else {
        const key = `R1:${event.generalId}#${event.incarnation}`;
        if (settled.has(key)) {
            skipped.push({ sourceId: r1.id, key, reason: 'ALREADY_SETTLED' });
        } else {
            settled.add(key);
            const { granted, crossedMilestones } = applyGain(event.generalId, r1.gain);
            grants.push({ sourceId: r1.id, targetGeneralId: event.generalId, key, requested: r1.gain, granted, crossedMilestones });
        }
    }

    // R2：學生終極覺醒時，傳承師加成；每傳承師每一世上限
    const r2 = config.sources.find(s => s.id === 'R2' && s.enabled);
    if (r2 && event.mentor) {
        const { generalId: mentorId, incarnation: mentorIncarnation } = event.mentor;
        const key = `R2:${mentorId}#${mentorIncarnation}#${event.generalId}`;
        const lifeKey = `${mentorId}#${mentorIncarnation}`;
        const used = mentorGain[lifeKey] ?? 0;
        const remainCap = Math.max(0, (r2.capPerIncarnation ?? 0) - used);
        if (settled.has(key)) {
            skipped.push({ sourceId: 'R2', key, reason: 'ALREADY_SETTLED' });
        } else if (remainCap <= 0) {
            skipped.push({ sourceId: 'R2', key, reason: 'MENTOR_LIFE_CAP' });
        } else {
            settled.add(key);
            const requested = Math.min(r2.gain, remainCap);
            const { granted, crossedMilestones } = applyGain(mentorId, requested);
            mentorGain[lifeKey] = used + granted;
            grants.push({ sourceId: 'R2', targetGeneralId: mentorId, key, requested, granted, crossedMilestones });
        }
    }

    return {
        ledger: {
            rates,
            settledKeys: Array.from(settled),
            mentorGainByLife: mentorGain,
        },
        grants,
        skipped,
    };
}
