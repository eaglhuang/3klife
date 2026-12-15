/**
 * AcademyAffix — 學府詞綴雛型（純函式，不依賴 cc，未接畫面，feature flag 預設關閉）。
 *
 * 合併兩份提案：
 * - 方案三「輪替詞綴」：前一屆結業摘要（學府＋評級＋師恩教官＋因子顏色）決定下屆自動套用的一個詞綴；
 *   有利有弊、淨點數為 0（強度中性）。
 * - 趣味題 3「二周目挑戰詞綴」：玩家自選加難詞綴，淨點數 <= 0，不利越多獎勵倍率越高，並有衝突與數量檢查。
 *
 * 資料：academy-affixes.json（詞綴、點數權重、旗標 enabled）、academy-affix-pools.json（抽選池）。
 * 旗標關閉時 resolveAcademyAffixes 回傳中性結果（無效果、獎勵 100%），呼叫端不用另外判斷。
 * 亂數沿用學府確定性 PRNG，同種子同結果。所有數值為 PM 暫定，待校準。
 */
import affixJson from '../../../../resources/data/academy-affixes.json';
import poolJson from '../../../../resources/data/academy-affix-pools.json';
import { AcademyRng } from './AcademyDeterministicRng';

export type AffixKind = 'rotation' | 'challenge';
export type AffixEffectType =
    | 'courseGainPct' | 'fatigueGainPct' | 'injuryRatePct' | 'factorStarBonus'
    | 'supportDisabled' | 'summerBiasPct' | 'restRecoveryPct' | 'gambleSuccessPct';
export type AffixTarget = 'all' | 'strategy' | 'martial' | 'life';

export interface AffixEffect {
    readonly type: AffixEffectType;
    readonly target: AffixTarget;
    readonly value: number;
}

export interface AcademyAffix {
    readonly id: string;
    readonly kind: AffixKind;
    readonly nameKey: string;
    readonly descKey: string;
    readonly effects: readonly AffixEffect[];
    readonly conflicts: readonly string[];
    /** 淨點數（十分之一點）：正為有利、負為不利 */
    readonly netTenths: number;
}

export interface AcademyAffixConfig {
    readonly enabled: boolean;
    readonly maxChallengeCount: number;
    readonly rewardPercentPerTenth: number;
    readonly maxRewardPercent: number;
    readonly pointWeightTenths: Readonly<Record<AffixEffectType, number>>;
    readonly affixes: readonly AcademyAffix[];
    readonly byGrade: Readonly<Record<string, readonly string[]>>;
    readonly byAcademy: Readonly<Record<string, readonly string[]>>;
    readonly tendencyByFactorColor: Readonly<Record<'blue' | 'red' | 'green', string>>;
}

/** 前一屆結業摘要（存檔只需這幾欄） */
export interface PrevGraduateSummary {
    readonly academyId: string;
    readonly grade: string;
    readonly mentorId?: string;
    readonly factorColors?: Partial<Record<'blue' | 'red' | 'green', number>>;
    /** 上一屆的輪替詞綴，抽選時盡量避開 */
    readonly prevAffixId?: string;
}

export interface AffixTotals {
    readonly courseGainPct: { strategy: number; martial: number; life: number };
    readonly fatigueGainPct: number;
    readonly injuryRatePct: number;
    readonly factorStarBonus: number;
    readonly supportDisabled: boolean;
    readonly summerBiasPct: { strategy: number; martial: number };
    readonly restRecoveryPct: number;
    readonly gambleSuccessPct: number;
}

export interface AffixResolution {
    readonly enabled: boolean;
    readonly rotationId: string | null;
    readonly challengeIds: readonly string[];
    readonly totals: AffixTotals;
    /** 結業獎勵倍率（百分比，100 為無加成） */
    readonly rewardPercent: number;
    /** 師恩教官重逢（下屆輔助卡池必出） */
    readonly reunionMentorId: string | null;
    /** 因子顏色決定的課程傾向（無資料為 null） */
    readonly courseTendency: string | null;
}

export interface ChallengeCheck {
    readonly ok: boolean;
    readonly reason: 'ok' | 'unknown' | 'notChallenge' | 'duplicate' | 'tooMany' | 'conflict';
    readonly detail?: string;
}

const EFFECT_TYPES: readonly AffixEffectType[] = [
    'courseGainPct', 'fatigueGainPct', 'injuryRatePct', 'factorStarBonus',
    'supportDisabled', 'summerBiasPct', 'restRecoveryPct', 'gambleSuccessPct',
];
const TARGETS: readonly AffixTarget[] = ['all', 'strategy', 'martial', 'life'];

function fail(msg: string): never {
    throw new Error(`academy affix: ${msg}`);
}

function isInt(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v);
}

/** 解析並驗證設定；點數不平衡、引用不存在、衝突不對稱一律丟錯。 */
export function parseAcademyAffixConfig(rawAffix: unknown, rawPool: unknown): AcademyAffixConfig {
    const a = rawAffix as Record<string, unknown>;
    const p = rawPool as Record<string, unknown>;
    if (typeof a !== 'object' || a === null || typeof p !== 'object' || p === null) fail('config missing');
    if (typeof a.enabled !== 'boolean') fail('enabled must be boolean');
    if (!isInt(a.maxChallengeCount) || a.maxChallengeCount < 1) fail('maxChallengeCount must be a positive integer');
    if (!isInt(a.rewardPercentPerTenth) || a.rewardPercentPerTenth < 0) fail('rewardPercentPerTenth invalid');
    if (!isInt(a.maxRewardPercent) || a.maxRewardPercent < 100) fail('maxRewardPercent invalid');
    const weights = a.pointWeightTenths as Record<string, unknown>;
    for (const t of EFFECT_TYPES) {
        if (!isInt(weights?.[t])) fail(`pointWeightTenths.${t} must be an integer`);
    }
    if (!Array.isArray(a.affixes) || a.affixes.length === 0) fail('affixes must be a non-empty array');
    const seen = new Set<string>();
    const affixes: AcademyAffix[] = (a.affixes as Array<Record<string, unknown>>).map((r) => {
        const id = r.id;
        if (typeof id !== 'string' || id.length === 0) fail('affix.id must be a non-empty string');
        if (seen.has(id)) fail(`duplicate id "${id}"`);
        seen.add(id);
        if (r.kind !== 'rotation' && r.kind !== 'challenge') fail(`${id}.kind invalid`);
        for (const k of ['nameKey', 'descKey'] as const) {
            if (typeof r[k] !== 'string' || (r[k] as string).length === 0) fail(`${id}.${k} missing`);
        }
        if (!Array.isArray(r.effects) || r.effects.length === 0) fail(`${id}.effects must be non-empty`);
        let net = 0;
        const effects = (r.effects as Array<Record<string, unknown>>).map((e) => {
            if (!EFFECT_TYPES.includes(e.type as AffixEffectType)) fail(`${id} unknown effect type "${String(e.type)}"`);
            if (!TARGETS.includes(e.target as AffixTarget)) fail(`${id} unknown target "${String(e.target)}"`);
            if (!isInt(e.value) || e.value === 0) fail(`${id} effect value must be a non-zero integer`);
            net += (weights[e.type as string] as number) * (e.value as number);
            return { type: e.type as AffixEffectType, target: e.target as AffixTarget, value: e.value as number };
        });
        if (r.kind === 'rotation' && net !== 0) fail(`${id} rotation net points must be 0, got ${net}`);
        if (r.kind === 'challenge' && net > 0) fail(`${id} challenge net points must be <= 0, got ${net}`);
        const conflicts = Array.isArray(r.conflicts) ? (r.conflicts as string[]) : [];
        return {
            id, kind: r.kind as AffixKind, nameKey: r.nameKey as string, descKey: r.descKey as string,
            effects, conflicts, netTenths: net,
        };
    });
    const byId = new Map(affixes.map((x) => [x.id, x]));
    for (const x of affixes) {
        for (const c of x.conflicts) {
            const other = byId.get(c);
            if (!other) fail(`${x.id} conflicts with unknown "${c}"`);
            if (x.kind !== 'challenge' || other.kind !== 'challenge') fail(`${x.id} conflicts must be challenge-only`);
            if (!other.conflicts.includes(x.id)) fail(`conflict ${x.id} <-> ${c} must be symmetric`);
        }
    }
    const checkPool = (name: string, table: unknown): Record<string, readonly string[]> => {
        const t = table as Record<string, unknown>;
        if (typeof t !== 'object' || t === null) fail(`${name} missing`);
        const out: Record<string, readonly string[]> = {};
        for (const key of Object.keys(t)) {
            const ids = t[key];
            if (!Array.isArray(ids) || ids.length === 0) fail(`${name}.${key} must be a non-empty array`);
            for (const id of ids as string[]) {
                if (byId.get(id)?.kind !== 'rotation') fail(`${name}.${key} references non-rotation "${id}"`);
            }
            out[key] = ids as string[];
        }
        return out;
    };
    const byGrade = checkPool('byGrade', p.byGrade);
    for (const g of ['S', 'A', 'B', 'C']) {
        if (!byGrade[g]) fail(`byGrade.${g} missing`);
    }
    const byAcademy = checkPool('byAcademy', p.byAcademy);
    const tendency = p.tendencyByFactorColor as Record<string, unknown>;
    for (const c of ['blue', 'red', 'green']) {
        if (typeof tendency?.[c] !== 'string') fail(`tendencyByFactorColor.${c} missing`);
    }
    return {
        enabled: a.enabled, maxChallengeCount: a.maxChallengeCount, rewardPercentPerTenth: a.rewardPercentPerTenth,
        maxRewardPercent: a.maxRewardPercent, pointWeightTenths: weights as Record<AffixEffectType, number>,
        affixes, byGrade, byAcademy, tendencyByFactorColor: tendency as AcademyAffixConfig['tendencyByFactorColor'],
    };
}

export const ACADEMY_AFFIX_CONFIG: AcademyAffixConfig = parseAcademyAffixConfig(affixJson, poolJson);

/** feature flag：預設 false，使用者選定後才改 JSON 的 enabled */
export function isAcademyAffixEnabled(config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG): boolean {
    return config.enabled;
}

export function getAcademyAffix(id: string, config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG): AcademyAffix {
    const hit = config.affixes.find((x) => x.id === id);
    if (!hit) fail(`unknown affix "${id}"`);
    return hit;
}

/** 輪替詞綴候選（評級池＋學府池，去重，順序固定） */
export function rotationCandidates(
    prev: Pick<PrevGraduateSummary, 'academyId' | 'grade'>,
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): readonly string[] {
    const ids = [...(config.byGrade[prev.grade] ?? []), ...(config.byAcademy[prev.academyId] ?? [])];
    return ids.filter((id, i) => ids.indexOf(id) === i);
}

/** 以前一屆摘要與種子抽出下屆輪替詞綴；候選多於一個時避開上一屆的詞綴。 */
export function pickRotationAffix(
    prev: PrevGraduateSummary,
    seedHex: string,
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): string | null {
    let pool = rotationCandidates(prev, config);
    if (pool.length === 0) return null;
    if (prev.prevAffixId && pool.length > 1) pool = pool.filter((id) => id !== prev.prevAffixId);
    const rng = new AcademyRng(seedHex);
    return pool[rng.pickWeighted(pool.map(() => 1), 'affix-rotation')];
}

/** 檢查玩家自選的挑戰詞綴：存在、皆為挑戰型、不重複、不超量、不互相衝突。 */
export function checkChallengeSelection(
    ids: readonly string[],
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): ChallengeCheck {
    if (ids.length > config.maxChallengeCount) return { ok: false, reason: 'tooMany' };
    const seen = new Set<string>();
    for (const id of ids) {
        const a = config.affixes.find((x) => x.id === id);
        if (!a) return { ok: false, reason: 'unknown', detail: id };
        if (a.kind !== 'challenge') return { ok: false, reason: 'notChallenge', detail: id };
        if (seen.has(id)) return { ok: false, reason: 'duplicate', detail: id };
        seen.add(id);
    }
    for (const id of ids) {
        const hit = getAcademyAffix(id, config).conflicts.find((c) => seen.has(c));
        if (hit) return { ok: false, reason: 'conflict', detail: `${id}<->${hit}` };
    }
    return { ok: true, reason: 'ok' };
}

/** 挑戰詞綴組合的獎勵倍率（百分比）：100 + 不利點數（十分之一點）× 係數，封頂 maxRewardPercent。 */
export function challengeRewardPercent(
    ids: readonly string[],
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): number {
    let hardship = 0;
    for (const id of ids) hardship += Math.max(0, -getAcademyAffix(id, config).netTenths);
    return Math.min(config.maxRewardPercent, 100 + hardship * config.rewardPercentPerTenth);
}

function emptyTotals(): AffixTotals {
    return {
        courseGainPct: { strategy: 0, martial: 0, life: 0 },
        fatigueGainPct: 0, injuryRatePct: 0, factorStarBonus: 0, supportDisabled: false,
        summerBiasPct: { strategy: 0, martial: 0 }, restRecoveryPct: 0, gambleSuccessPct: 0,
    };
}

/** 把多個詞綴的效果加總成一份修正量（不改任何既有規則檔，由呼叫端自行套用）。 */
export function combineAffixEffects(
    ids: readonly string[],
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): AffixTotals {
    const t = emptyTotals() as {
        -readonly [K in keyof AffixTotals]: AffixTotals[K] extends object ? { [P in keyof AffixTotals[K]]: number } : AffixTotals[K];
    };
    const stats = ['strategy', 'martial', 'life'] as const;
    for (const id of ids) {
        for (const e of getAcademyAffix(id, config).effects) {
            const targets = e.target === 'all' ? stats : [e.target as 'strategy' | 'martial' | 'life'];
            switch (e.type) {
                case 'courseGainPct': for (const s of targets) t.courseGainPct[s] += e.value; break;
                case 'summerBiasPct':
                    for (const s of targets) if (s !== 'life') t.summerBiasPct[s] += e.value;
                    break;
                case 'supportDisabled': t.supportDisabled = true; break;
                default: (t[e.type] as number) += e.value;
            }
        }
    }
    return t as AffixTotals;
}

/** 由因子顏色分布決定課程傾向；顏色數量相同時依 藍＞紅＞綠；全 0 或沒資料回傳 null。 */
export function courseTendencyOf(
    colors: PrevGraduateSummary['factorColors'],
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): string | null {
    let best: 'blue' | 'red' | 'green' | null = null;
    let bestN = 0;
    for (const c of ['blue', 'red', 'green'] as const) {
        const n = colors?.[c] ?? 0;
        if (n > bestN) { best = c; bestN = n; }
    }
    return best ? config.tendencyByFactorColor[best] : null;
}

export interface ResolveAffixInput {
    readonly prev?: PrevGraduateSummary;
    readonly challengeIds?: readonly string[];
    readonly seedHex: string;
}

/**
 * 入學時一次解出本屆詞綴。旗標關閉：回傳中性結果（enabled=false、無效果、獎勵 100%）。
 * 旗標開啟：挑戰選擇不合法直接丟錯（呼叫端應先用 checkChallengeSelection 擋）。
 */
export function resolveAcademyAffixes(
    input: ResolveAffixInput,
    config: AcademyAffixConfig = ACADEMY_AFFIX_CONFIG,
): AffixResolution {
    if (!config.enabled) {
        return {
            enabled: false, rotationId: null, challengeIds: [], totals: emptyTotals(),
            rewardPercent: 100, reunionMentorId: null, courseTendency: null,
        };
    }
    const challengeIds = input.challengeIds ?? [];
    const check = checkChallengeSelection(challengeIds, config);
    if (!check.ok) fail(`invalid challenge selection (${check.reason}${check.detail ? `: ${check.detail}` : ''})`);
    const rotationId = input.prev ? pickRotationAffix(input.prev, input.seedHex, config) : null;
    const active = rotationId ? [rotationId, ...challengeIds] : [...challengeIds];
    return {
        enabled: true,
        rotationId,
        challengeIds: [...challengeIds],
        totals: combineAffixEffects(active, config),
        rewardPercent: challengeRewardPercent(challengeIds, config),
        reunionMentorId: input.prev?.mentorId ?? null,
        courseTendency: input.prev ? courseTendencyOf(input.prev.factorColors, config) : null,
    };
}

/**
 * 把本屆解出的詞綴（輪替＋挑戰）記進快照的 affixIdsSeen（去重），成就 affixCollectCount 由它算。
 * 旗標關閉（enabled=false）或沒有詞綴時原樣回傳；詞綴功能接進入學流程時在入學後呼叫一次。
 */
export function withAffixesSeen<T extends { affixIdsSeen?: string[] }>(snapshot: T, resolution: AffixResolution): T {
    if (!resolution.enabled) return snapshot;
    const ids = [resolution.rotationId, ...resolution.challengeIds].filter((id): id is string => typeof id === 'string');
    if (ids.length === 0) return snapshot;
    return { ...snapshot, affixIdsSeen: Array.from(new Set([...(snapshot.affixIdsSeen ?? []), ...ids])) };
}
