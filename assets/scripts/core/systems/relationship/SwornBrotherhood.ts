// @spec-source → 傳世名酒杜康屠蘇青梅煮酒宴飲結義與割袍斷義狀態機規格書.md (doc_spec_0743) §3
/**
 * 結拜（桃園式）純邏輯：資格判定、結拜流程狀態、結拜後效果、存讀檔正規化。
 *
 * 本檔不碰場景、不讀好感度模組。好感門檻由呼叫端以參數傳入；數值預設在
 * assets/resources/data/relationship/sworn-tuning.json（暫定）。
 *
 * Unity 對照：流程狀態像一張小型 StateMachine 表，每個事件回傳新狀態（不改舊物件）；
 * normalize* 像 JsonUtility 讀檔後的欄位驗證。
 */

export const SWORN_SAVE_VERSION = 1;

/** 結拜流程文字鍵（i18n 前綴 SWORN，本檔只給鍵，文字由 i18n 分檔提供） */
export const SWORN_TEXT_KEYS = {
    offer: 'SWORN.CEREMONY.OFFER',
    accept: 'SWORN.CEREMONY.ACCEPT',
    formed: 'SWORN.CEREMONY.FORMED',
    relayPrefix: 'SWORN.RELAY.',
} as const;

export type SwornPactStatus = 'OFFERED' | 'SWORN';

export type SwornDenyReason =
    | 'TOO_FEW'
    | 'TOO_MANY'
    | 'DUPLICATE'
    | 'AFFINITY_LOW'
    | 'PERSONALITY_CLASH'
    | 'ALREADY_IN_PACT'
    | 'NEED_WINE';

export interface SwornTuning {
    readonly affinityThreshold: number;
    readonly minMembers: number;
    readonly maxMembers: number;
    readonly highRarities: readonly string[];
    readonly incompatiblePersonalityPairs: readonly (readonly [string, string])[];
    readonly loyaltyMax: number;
    /** 同場判定：棋盤格 Chebyshev 距離 ≤ 此值視為並肩 */
    readonly sameFieldRange: number;
    readonly attackPctPerBrother: number;
    readonly defensePctPerBrother: number;
    readonly maxBrothersCounted: number;
    readonly relayCooldownTicks: number;
    readonly relayKinds: readonly string[];
}

export interface SwornCandidate {
    readonly generalId: string;
    readonly rarity?: string;
    /** 性格標籤（如 ambitious、righteous）；缺值視為與誰都相容 */
    readonly personality?: string;
}

/** 好感度表：key 由 swornAffinityKey 產生（順序無關） */
export type SwornAffinityTable = Readonly<Record<string, number>>;

export interface SwornEligibility {
    readonly ok: boolean;
    readonly reasons: readonly SwornDenyReason[];
    /** 成員間最低好感度；無法計算（人數不足）時為 null */
    readonly lowestAffinity: number | null;
}

export interface SwornPact {
    readonly pactId: string;
    readonly memberIds: readonly string[];
    readonly status: SwornPactStatus;
    readonly acceptedIds: readonly string[];
    readonly formedTick: number | null;
    readonly wineId: string | null;
    readonly lastRelayTick: number | null;
}

export interface SwornState {
    readonly version: number;
    readonly pacts: readonly SwornPact[];
}

export interface SwornBattleBonus {
    readonly attackPct: number;
    readonly defensePct: number;
    readonly brotherIds: readonly string[];
}

export interface SwornRelayMessage {
    readonly pactId: string;
    readonly fromId: string;
    readonly toId: string;
    readonly kind: string;
    readonly textKey: string;
}

export const DEFAULT_SWORN_TUNING: SwornTuning = {
    affinityThreshold: 60,
    minMembers: 2,
    maxMembers: 3,
    highRarities: ['SSR', 'UR'],
    incompatiblePersonalityPairs: [
        ['ambitious', 'righteous'],
        ['proud', 'gentle'],
    ],
    loyaltyMax: 100,
    sameFieldRange: 3,
    attackPctPerBrother: 0.05,
    defensePctPerBrother: 0.05,
    maxBrothersCounted: 2,
    relayCooldownTicks: 30,
    relayKinds: ['GREET', 'WORRY', 'TOAST', 'LETTER'],
};

/** 硬上限：規格寫死 2～3 人，JSON 不能把它放大 */
const SWORN_HARD_MAX_MEMBERS = 3;

// ---------------------------------------------------------------------------
// 基礎工具
// ---------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function finiteOr(v: unknown, fallback: number): number {
    return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function nonNegOr(v: unknown, fallback: number): number {
    const n = finiteOr(v, fallback);
    return n < 0 ? fallback : n;
}

function cleanStrings(v: unknown): string[] {
    if (!Array.isArray(v)) return [];
    const out: string[] = [];
    for (const item of v) {
        if (typeof item !== 'string') continue;
        const s = item.trim();
        if (s !== '' && !out.includes(s)) out.push(s);
    }
    return out;
}

/** 好感度鍵：兩人順序無關 */
export function swornAffinityKey(a: string, b: string): string {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function isIncompatible(tuning: SwornTuning, a: string | undefined, b: string | undefined): boolean {
    if (!a || !b) return false;
    return tuning.incompatiblePersonalityPairs.some(
        ([x, y]) => (x === a && y === b) || (x === b && y === a),
    );
}

// ---------------------------------------------------------------------------
// 數值正規化（JSON 壞值退回預設）
// ---------------------------------------------------------------------------

export function normalizeSwornTuning(raw: unknown): SwornTuning {
    const d = DEFAULT_SWORN_TUNING;
    const r: Record<string, unknown> = isRecord(raw) ? raw : {};

    const maxMembers = Math.min(
        SWORN_HARD_MAX_MEMBERS,
        Math.max(2, Math.floor(finiteOr(r.maxMembers, d.maxMembers))),
    );
    const minMembers = Math.min(
        maxMembers,
        Math.max(2, Math.floor(finiteOr(r.minMembers, d.minMembers))),
    );

    const highRarities = cleanStrings(r.highRarities);
    const relayKinds = cleanStrings(r.relayKinds);

    const pairs: [string, string][] = [];
    if (Array.isArray(r.incompatiblePersonalityPairs)) {
        for (const p of r.incompatiblePersonalityPairs) {
            if (Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string') {
                pairs.push([p[0], p[1]]);
            }
        }
    }

    return {
        affinityThreshold: nonNegOr(r.affinityThreshold, d.affinityThreshold),
        minMembers,
        maxMembers,
        highRarities: highRarities.length > 0 ? highRarities : [...d.highRarities],
        incompatiblePersonalityPairs: Array.isArray(r.incompatiblePersonalityPairs) ? pairs : d.incompatiblePersonalityPairs,
        loyaltyMax: nonNegOr(r.loyaltyMax, d.loyaltyMax),
        sameFieldRange: nonNegOr(r.sameFieldRange, d.sameFieldRange),
        attackPctPerBrother: nonNegOr(r.attackPctPerBrother, d.attackPctPerBrother),
        defensePctPerBrother: nonNegOr(r.defensePctPerBrother, d.defensePctPerBrother),
        maxBrothersCounted: Math.floor(nonNegOr(r.maxBrothersCounted, d.maxBrothersCounted)),
        relayCooldownTicks: nonNegOr(r.relayCooldownTicks, d.relayCooldownTicks),
        relayKinds: relayKinds.length > 0 ? relayKinds : [...d.relayKinds],
    };
}

// ---------------------------------------------------------------------------
// 資格判定
// ---------------------------------------------------------------------------

export function createEmptySwornState(): SwornState {
    return { version: SWORN_SAVE_VERSION, pacts: [] };
}

/** 找出某武將所在的結拜（OFFERED 或 SWORN），沒有則回傳 null */
export function findSwornPactOf(state: SwornState, generalId: string): SwornPact | null {
    return state.pacts.find(p => p.memberIds.includes(generalId)) ?? null;
}

/**
 * 判定一組武將能否結拜。會列出所有不通過的原因（不是遇到第一個就停）。
 * @param affinityThreshold 好感門檻（由呼叫端傳入，本檔不讀好感度模組）
 * @param wineId 目前備的酒；null 表示沒有酒
 */
export function evaluateSwornEligibility(
    candidates: readonly SwornCandidate[],
    affinity: SwornAffinityTable,
    affinityThreshold: number,
    tuning: SwornTuning,
    state: SwornState,
    wineId: string | null,
): SwornEligibility {
    const reasons: SwornDenyReason[] = [];
    const ids = candidates.map(c => c.generalId);

    if (ids.length < tuning.minMembers) reasons.push('TOO_FEW');
    if (ids.length > tuning.maxMembers) reasons.push('TOO_MANY');
    if (new Set(ids).size !== ids.length) reasons.push('DUPLICATE');

    if (ids.some(id => findSwornPactOf(state, id) !== null)) reasons.push('ALREADY_IN_PACT');

    let lowest: number | null = null;
    let affinityLow = false;
    let personalityClash = false;
    for (let i = 0; i < candidates.length; i++) {
        for (let j = i + 1; j < candidates.length; j++) {
            const a = candidates[i];
            const b = candidates[j];
            if (a.generalId === b.generalId) continue;
            const v = finiteOr(affinity[swornAffinityKey(a.generalId, b.generalId)], 0);
            lowest = lowest === null ? v : Math.min(lowest, v);
            if (v < affinityThreshold) affinityLow = true;
            if (isIncompatible(tuning, a.personality, b.personality)) personalityClash = true;
        }
    }
    if (affinityLow) reasons.push('AFFINITY_LOW');
    if (personalityClash) reasons.push('PERSONALITY_CLASH');

    const needsWine = candidates.some(c => c.rarity !== undefined && tuning.highRarities.includes(c.rarity));
    if (needsWine && (wineId === null || wineId === '')) reasons.push('NEED_WINE');

    return { ok: reasons.length === 0, reasons, lowestAffinity: candidates.length >= 2 ? lowest : null };
}

// ---------------------------------------------------------------------------
// 結拜流程狀態機
// ---------------------------------------------------------------------------

export interface SwornProposeResult {
    readonly state: SwornState;
    readonly eligibility: SwornEligibility;
    /** 成功發出邀約時為新結拜 ID；否則 null */
    readonly pactId: string | null;
}

/**
 * 發起結拜（IDLE → OFFERED）。發起人（第一位）自動視為已同意。
 * 資格不通過時狀態不變。
 */
export function proposeSworn(
    state: SwornState,
    candidates: readonly SwornCandidate[],
    affinity: SwornAffinityTable,
    affinityThreshold: number,
    tuning: SwornTuning,
    wineId: string | null,
): SwornProposeResult {
    const eligibility = evaluateSwornEligibility(candidates, affinity, affinityThreshold, tuning, state, wineId);
    if (!eligibility.ok) return { state, eligibility, pactId: null };

    const ids = candidates.map(c => c.generalId);
    const pactId = `SWORN_${[...ids].sort().join('+')}`;
    const pact: SwornPact = {
        pactId,
        memberIds: ids,
        status: 'OFFERED',
        acceptedIds: [ids[0]],
        formedTick: null,
        wineId,
        lastRelayTick: null,
    };
    return { state: { ...state, pacts: [...state.pacts, pact] }, eligibility, pactId };
}

export type SwornAcceptOutcome = 'NOT_FOUND' | 'NOT_MEMBER' | 'ALREADY_ACCEPTED' | 'WAITING' | 'SWORN';

export function acceptSworn(
    state: SwornState,
    pactId: string,
    generalId: string,
    tick: number,
): { state: SwornState; outcome: SwornAcceptOutcome } {
    const pact = state.pacts.find(p => p.pactId === pactId && p.status === 'OFFERED');
    if (!pact) return { state, outcome: 'NOT_FOUND' };
    if (!pact.memberIds.includes(generalId)) return { state, outcome: 'NOT_MEMBER' };
    if (pact.acceptedIds.includes(generalId)) return { state, outcome: 'ALREADY_ACCEPTED' };

    const accepted = [...pact.acceptedIds, generalId];
    const complete = pact.memberIds.every(id => accepted.includes(id));
    const next: SwornPact = complete
        ? { ...pact, acceptedIds: [...pact.memberIds], status: 'SWORN', formedTick: tick }
        : { ...pact, acceptedIds: accepted };
    return {
        state: { ...state, pacts: state.pacts.map(p => (p.pactId === pactId ? next : p)) },
        outcome: complete ? 'SWORN' : 'WAITING',
    };
}

/** 有人婉拒：邀約整個撤銷，回到 IDLE。只有 OFFERED 可以婉拒。 */
export function declineSworn(state: SwornState, pactId: string, generalId: string): SwornState {
    const pact = state.pacts.find(p => p.pactId === pactId);
    if (!pact || pact.status !== 'OFFERED' || !pact.memberIds.includes(generalId)) return state;
    return { ...state, pacts: state.pacts.filter(p => p.pactId !== pactId) };
}

// ---------------------------------------------------------------------------
// 結拜後效果
// ---------------------------------------------------------------------------

/** 忠誠是否鎖定：結拜成立後，成員忠誠不會下降（只能維持或上升） */
export function isLoyaltyLocked(state: SwornState, generalId: string): boolean {
    const pact = findSwornPactOf(state, generalId);
    return pact !== null && pact.status === 'SWORN';
}

/** 套用忠誠變化。結拜成員忠誠鎖定：負值一律忽略。結果夾在 [0, loyaltyMax]。 */
export function applyLoyaltyDelta(
    state: SwornState,
    generalId: string,
    current: number,
    delta: number,
    tuning: SwornTuning,
): number {
    const base = finiteOr(current, 0);
    const change = finiteOr(delta, 0);
    if (isLoyaltyLocked(state, generalId) && change < 0) {
        return Math.min(tuning.loyaltyMax, Math.max(0, base));
    }
    return Math.min(tuning.loyaltyMax, Math.max(0, base + change));
}

/**
 * 同場作戰小加成：與自己同場（距離 ≤ sameFieldRange）的結拜兄弟，每人加攻防，
 * 最多計 maxBrothersCounted 人。位置缺值的兄弟不計。
 */
export function computeSwornBattleBonus(
    state: SwornState,
    generalId: string,
    positions: Readonly<Record<string, { readonly x: number; readonly y: number }>>,
    tuning: SwornTuning,
): SwornBattleBonus {
    const none: SwornBattleBonus = { attackPct: 0, defensePct: 0, brotherIds: [] };
    const pact = findSwornPactOf(state, generalId);
    const self = positions[generalId];
    if (!pact || pact.status !== 'SWORN' || !self) return none;

    const nearby: string[] = [];
    for (const id of pact.memberIds) {
        if (id === generalId) continue;
        const p = positions[id];
        if (!p) continue;
        const dist = Math.max(Math.abs(p.x - self.x), Math.abs(p.y - self.y));
        if (dist <= tuning.sameFieldRange) nearby.push(id);
    }
    const counted = nearby.slice(0, tuning.maxBrothersCounted);
    return {
        attackPct: counted.length * tuning.attackPctPerBrother,
        defensePct: counted.length * tuning.defensePctPerBrother,
        brotherIds: counted,
    };
}

/**
 * 互相傳話：結拜成立後，某人可向另一位兄弟傳話。受冷卻限制；
 * 收信人依 tick 輪流，文字類型依 tick 輪流（確定性，方便重播與測試）。
 */
export function pickSwornRelay(
    state: SwornState,
    fromId: string,
    tick: number,
    tuning: SwornTuning,
): { state: SwornState; message: SwornRelayMessage | null } {
    const pact = findSwornPactOf(state, fromId);
    if (!pact || pact.status !== 'SWORN') return { state, message: null };
    if (pact.lastRelayTick !== null && tick - pact.lastRelayTick < tuning.relayCooldownTicks) {
        return { state, message: null };
    }

    const others = pact.memberIds.filter(id => id !== fromId);
    if (others.length === 0 || tuning.relayKinds.length === 0) return { state, message: null };

    const toId = others[Math.abs(tick) % others.length];
    const kind = tuning.relayKinds[Math.abs(tick) % tuning.relayKinds.length];
    const message: SwornRelayMessage = {
        pactId: pact.pactId,
        fromId,
        toId,
        kind,
        textKey: `${SWORN_TEXT_KEYS.relayPrefix}${kind}`,
    };
    const next: SwornPact = { ...pact, lastRelayTick: tick };
    return {
        state: { ...state, pacts: state.pacts.map(p => (p.pactId === pact.pactId ? next : p)) },
        message,
    };
}

// ---------------------------------------------------------------------------
// 存讀檔正規化
// ---------------------------------------------------------------------------

/**
 * 讀檔正規化：壞資料一律丟棄或修正，不會丟例外。
 * - 成員去重、只留字串、人數須在 [minMembers, maxMembers]
 * - 同一武將只能屬於一個結拜，後面重複的整筆丟掉
 * - SWORN 的 acceptedIds 一律補滿；OFFERED 只保留成員內的同意名單
 */
export function normalizeSwornState(raw: unknown, tuning: SwornTuning = DEFAULT_SWORN_TUNING): SwornState {
    if (!isRecord(raw) || !Array.isArray(raw.pacts)) return createEmptySwornState();

    const claimed = new Set<string>();
    const pacts: SwornPact[] = [];
    const seenIds = new Set<string>();

    for (const item of raw.pacts) {
        if (!isRecord(item)) continue;
        const pactId = typeof item.pactId === 'string' ? item.pactId.trim() : '';
        if (pactId === '' || seenIds.has(pactId)) continue;

        const memberIds = cleanStrings(item.memberIds).slice(0, tuning.maxMembers);
        if (memberIds.length < tuning.minMembers) continue;
        if (memberIds.some(id => claimed.has(id))) continue;

        const status: SwornPactStatus | null =
            item.status === 'OFFERED' || item.status === 'SWORN' ? item.status : null;
        if (status === null) continue;

        const acceptedRaw = cleanStrings(item.acceptedIds).filter(id => memberIds.includes(id));
        const acceptedIds = status === 'SWORN' ? [...memberIds] : acceptedRaw;
        const formedTick =
            status === 'SWORN' ? finiteOr(item.formedTick, 0) : null;
        const lastRelayTick = typeof item.lastRelayTick === 'number' && Number.isFinite(item.lastRelayTick)
            ? item.lastRelayTick
            : null;
        const wineId = typeof item.wineId === 'string' && item.wineId.trim() !== '' ? item.wineId.trim() : null;

        memberIds.forEach(id => claimed.add(id));
        seenIds.add(pactId);
        pacts.push({ pactId, memberIds, status, acceptedIds, formedTick, wineId, lastRelayTick });
    }

    return { version: SWORN_SAVE_VERSION, pacts };
}

/** 存檔用：先正規化再輸出（純資料，可直接 JSON.stringify） */
export function serializeSwornState(state: SwornState, tuning: SwornTuning = DEFAULT_SWORN_TUNING): SwornState {
    return normalizeSwornState(JSON.parse(JSON.stringify(state)), tuning);
}
