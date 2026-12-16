// @spec-source → 學府深度稽核 12/12 第 2 項「隱藏事件」
/**
 * AcademyHiddenEvent — 學府隱藏事件判定（純邏輯，不依賴 cc，未接畫面，功能旗標預設關閉）。
 *
 * 觸發條件全在 academy-hidden-events.json：出身、五維門檻、偏科差距、回合、勁敵落敗次數、外出次數。
 * 條件全部成立才觸發；已見過的事件不再觸發；旗標關閉時一律回空。
 *
 * 接線（flowguard）：季事件抽選前呼叫 findHiddenEvents(ctx, seenIds)，取第一則顯示並把 id 記進已見清單。
 *
 * Unity 對照：像一張只讀的成就觸發表，每回合拿玩家狀態逐條比對。
 */
import rawConfig from '../../../../resources/data/academy-hidden-events.json';
import { ACADEMY_STAT_KEYS, type AcademyStatKey } from './AcademyTypes';

export interface HiddenEventConditions {
    readonly origins?: readonly string[];
    readonly statMin?: Readonly<Partial<Record<AcademyStatKey, number>>>;
    readonly statMax?: Readonly<Partial<Record<AcademyStatKey, number>>>;
    /** 五維最高減最低 >= 此值 */
    readonly spreadMin?: number;
    readonly roundMin?: number;
    readonly roundMax?: number;
    /** 勁敵累計落敗次數 >= 此值 */
    readonly rivalLossMin?: number;
    /** 外出次數 <= 此值（0 表示從不外出） */
    readonly outingMax?: number;
}

export interface HiddenEventDef {
    readonly id: string;
    readonly priority: number;
    readonly nameKey: string;
    readonly textKey: string;
    readonly hintKey: string;
    readonly conditions: HiddenEventConditions;
    readonly statDelta: Readonly<Partial<Record<AcademyStatKey, number>>>;
}

export interface HiddenEventConfig {
    readonly schemaVersion: number;
    readonly enabled: boolean;
    readonly maxTotalStatDelta: number;
    readonly events: readonly HiddenEventDef[];
}

export interface HiddenEventContext {
    readonly origin?: string;
    readonly stats: Readonly<Record<AcademyStatKey, number>>;
    readonly round: number;
    readonly rivalLosses: number;
    readonly outingCount: number;
}

function fail(msg: string): never {
    throw new Error(`academy hidden event: ${msg}`);
}

function checkStatMap(id: string, what: string, m: unknown): void {
    if (m === undefined) return;
    if (typeof m !== 'object' || m === null) fail(`${id}.${what} must be object`);
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
        if (!ACADEMY_STAT_KEYS.includes(k as AcademyStatKey)) fail(`${id}.${what} unknown stat "${k}"`);
        if (typeof v !== 'number' || !Number.isFinite(v)) fail(`${id}.${what}.${k} must be number`);
    }
}

/** 解析並驗證設定；缺欄位、重複 id、無條件、加成超限一律丟錯。 */
export function parseHiddenEventConfig(raw: unknown): HiddenEventConfig {
    const r = raw as Record<string, unknown>;
    if (typeof r !== 'object' || r === null) fail('config missing');
    if (typeof r.enabled !== 'boolean') fail('enabled must be boolean');
    const cap = r.maxTotalStatDelta;
    if (typeof cap !== 'number' || !Number.isFinite(cap) || cap < 0) fail('maxTotalStatDelta invalid');
    if (!Array.isArray(r.events) || r.events.length === 0) fail('events must be non-empty');
    const seen = new Set<string>();
    for (const e of r.events as Array<Record<string, unknown>>) {
        const id = e.id;
        if (typeof id !== 'string' || id.length === 0) fail('event.id invalid');
        if (seen.has(id)) fail(`duplicate id "${id}"`);
        seen.add(id);
        for (const k of ['nameKey', 'textKey', 'hintKey']) {
            if (typeof e[k] !== 'string' || (e[k] as string).length === 0) fail(`${id}.${k} invalid`);
        }
        if (typeof e.priority !== 'number') fail(`${id}.priority invalid`);
        const c = e.conditions as Record<string, unknown>;
        if (typeof c !== 'object' || c === null || Object.keys(c).length === 0) fail(`${id}.conditions must be non-empty`);
        checkStatMap(id, 'statMin', c.statMin);
        checkStatMap(id, 'statMax', c.statMax);
        for (const k of ['spreadMin', 'roundMin', 'roundMax', 'rivalLossMin', 'outingMax']) {
            if (c[k] !== undefined && (typeof c[k] !== 'number' || !Number.isFinite(c[k] as number))) fail(`${id}.${k} must be number`);
        }
        if (c.origins !== undefined && (!Array.isArray(c.origins) || c.origins.length === 0)) fail(`${id}.origins invalid`);
        checkStatMap(id, 'statDelta', e.statDelta);
        const total = Object.values((e.statDelta ?? {}) as Record<string, number>).reduce((s, v) => s + Math.abs(v), 0);
        if (total > cap) fail(`${id}.statDelta total ${total} exceeds ${cap}`);
    }
    return raw as HiddenEventConfig;
}

export const HIDDEN_EVENT_CONFIG: HiddenEventConfig = parseHiddenEventConfig(rawConfig);

export function isHiddenEventEnabled(config: HiddenEventConfig = HIDDEN_EVENT_CONFIG): boolean {
    return config.enabled === true;
}

/** 單一事件條件是否全部成立（不看旗標與已見清單）。 */
export function matchesConditions(c: HiddenEventConditions, ctx: HiddenEventContext): boolean {
    if (!ctx || !ctx.stats) return false;
    const round = Number.isFinite(ctx.round) ? ctx.round : 0;
    if (c.origins && !(typeof ctx.origin === 'string' && c.origins.includes(ctx.origin))) return false;
    if (c.roundMin !== undefined && round < c.roundMin) return false;
    if (c.roundMax !== undefined && round > c.roundMax) return false;
    if (c.rivalLossMin !== undefined && !(ctx.rivalLosses >= c.rivalLossMin)) return false;
    if (c.outingMax !== undefined && !(ctx.outingCount <= c.outingMax)) return false;
    for (const k of ACADEMY_STAT_KEYS) {
        const v = ctx.stats[k];
        if (!Number.isFinite(v)) return false;
        const lo = c.statMin?.[k];
        const hi = c.statMax?.[k];
        if (lo !== undefined && v < lo) return false;
        if (hi !== undefined && v > hi) return false;
    }
    if (c.spreadMin !== undefined) {
        const vals = ACADEMY_STAT_KEYS.map((k) => ctx.stats[k]);
        if (Math.max(...vals) - Math.min(...vals) < c.spreadMin) return false;
    }
    return true;
}

/** 目前可觸發的隱藏事件（依 priority 由小到大）；旗標關閉回空，已見過的略過。 */
export function findHiddenEvents(
    ctx: HiddenEventContext,
    seenIds: readonly string[] = [],
    config: HiddenEventConfig = HIDDEN_EVENT_CONFIG,
): HiddenEventDef[] {
    if (!isHiddenEventEnabled(config)) return [];
    return config.events
        .filter((e) => !seenIds.includes(e.id) && matchesConditions(e.conditions, ctx))
        .sort((a, b) => a.priority - b.priority);
}

/** 圖鑑剪影用：未見過事件的提示文案 key（旗標關閉回空）。 */
export function listHiddenEventHints(seenIds: readonly string[] = [], config: HiddenEventConfig = HIDDEN_EVENT_CONFIG): string[] {
    if (!isHiddenEventEnabled(config)) return [];
    return config.events.filter((e) => !seenIds.includes(e.id)).map((e) => e.hintKey);
}
