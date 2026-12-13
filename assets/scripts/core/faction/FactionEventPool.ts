/**
 * FactionEventPool — 人物層態度與事件池格式（包 23 M2，P23-F02，PROG-2-10626）
 *
 * 純函式：讀取事件池（已解析的 JSON 物件）、驗證格式、依態度條件與冷卻抽選事件，
 * 並把事件效果套用到 FactionRelationModel（F01）。
 * 不讀寫檔案、不寫存檔、不發事件；呼叫端依回傳結果自行 emit `faction.attitudeChanged`。
 * 亂數由呼叫端以 `() => number`（回傳 [0,1)）注入。
 *
 * 所有數值為 provisional，待平衡卡定案後再調整。
 */
import { FACTION_ATTITUDE_AXES, type FactionAttitude, type FactionAttitudeAxis } from '../shared-base/SharedBaseTypes';
import { applyAttitudeDelta, type AttitudeUpdateResult } from './FactionRelationModel';

/** 事件層別（M2 只開人物層；戰爭、外交等層於 M4 再追加）。 */
export const FACTION_EVENT_LAYERS = ['person'] as const;
export type FactionEventLayer = typeof FACTION_EVENT_LAYERS[number];

/** 觸發條件：某一軸的數值需落在 [min, max]（含端點）；缺省的一側不限制。 */
export interface FactionEventTrigger {
    readonly axis: FactionAttitudeAxis;
    readonly min?: number;
    readonly max?: number;
}

export interface FactionEventEffect {
    readonly axis: FactionAttitudeAxis;
    readonly delta: number;
}

/** 玩家介入選項。 */
export interface FactionEventChoice {
    readonly id: string;
    readonly label: string;
    readonly effects: readonly FactionEventEffect[];
}

export interface FactionEventDef {
    readonly id: string;
    readonly layer: FactionEventLayer;
    /** 全部條件皆須成立。空陣列表示無條件。 */
    readonly triggers: readonly FactionEventTrigger[];
    /** 抽選權重，需為正有限數（provisional）。 */
    readonly weight: number;
    /** 同一事件再次出現所需的最少季數（整數，0 表示無冷卻）。 */
    readonly cooldownSeasons: number;
    /** 未選擇介入選項時的預設效果。 */
    readonly effects: readonly FactionEventEffect[];
    readonly choices: readonly FactionEventChoice[];
}

export interface FactionEventPool {
    readonly version: 1;
    readonly provisional: true;
    readonly events: readonly FactionEventDef[];
}

export interface FactionEventRejection {
    /** 原始陣列中的索引。 */
    readonly index: number;
    readonly id: string | null;
    readonly errors: readonly string[];
}

export interface FactionEventPoolLoadResult {
    /** 通過驗證的事件（依原始順序）。 */
    readonly events: readonly FactionEventDef[];
    /** 被拒絕的事件與原因。 */
    readonly rejected: readonly FactionEventRejection[];
    /** 頂層格式錯誤（例如不是物件、缺 events 陣列）；有值時 events 為空。 */
    readonly topLevelErrors: readonly string[];
}

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0;
}

function isAxis(value: unknown): value is FactionAttitudeAxis {
    return typeof value === 'string' && (FACTION_ATTITUDE_AXES as readonly string[]).includes(value);
}

function isLayer(value: unknown): value is FactionEventLayer {
    return typeof value === 'string' && (FACTION_EVENT_LAYERS as readonly string[]).includes(value);
}

function parseEffects(raw: unknown, where: string, errors: string[]): FactionEventEffect[] {
    if (!Array.isArray(raw)) {
        errors.push(`${where} 必須為陣列`);
        return [];
    }
    const out: FactionEventEffect[] = [];
    raw.forEach((item, i) => {
        if (!isRecord(item)) {
            errors.push(`${where}[${i}] 必須為物件`);
            return;
        }
        if (!isAxis(item.axis)) {
            errors.push(`${where}[${i}].axis 不是已知的勢力軸`);
            return;
        }
        if (typeof item.delta !== 'number' || !Number.isFinite(item.delta)) {
            errors.push(`${where}[${i}].delta 必須為有限數字`);
            return;
        }
        out.push({ axis: item.axis, delta: item.delta });
    });
    return out;
}

function parseTriggers(raw: unknown, errors: string[]): FactionEventTrigger[] {
    if (!Array.isArray(raw)) {
        errors.push('triggers 必須為陣列');
        return [];
    }
    const out: FactionEventTrigger[] = [];
    raw.forEach((item, i) => {
        if (!isRecord(item)) {
            errors.push(`triggers[${i}] 必須為物件`);
            return;
        }
        if (!isAxis(item.axis)) {
            errors.push(`triggers[${i}].axis 不是已知的勢力軸`);
            return;
        }
        const min = item.min;
        const max = item.max;
        if (min !== undefined && (typeof min !== 'number' || !Number.isFinite(min))) {
            errors.push(`triggers[${i}].min 必須為有限數字或省略`);
            return;
        }
        if (max !== undefined && (typeof max !== 'number' || !Number.isFinite(max))) {
            errors.push(`triggers[${i}].max 必須為有限數字或省略`);
            return;
        }
        if (typeof min === 'number' && typeof max === 'number' && min > max) {
            errors.push(`triggers[${i}] 的 min 不可大於 max`);
            return;
        }
        out.push({
            axis: item.axis,
            ...(typeof min === 'number' ? { min } : {}),
            ...(typeof max === 'number' ? { max } : {}),
        });
    });
    return out;
}

function parseChoices(raw: unknown, errors: string[]): FactionEventChoice[] {
    if (raw === undefined) {
        return [];
    }
    if (!Array.isArray(raw)) {
        errors.push('choices 必須為陣列或省略');
        return [];
    }
    const out: FactionEventChoice[] = [];
    const seen = new Set<string>();
    raw.forEach((item, i) => {
        if (!isRecord(item)) {
            errors.push(`choices[${i}] 必須為物件`);
            return;
        }
        if (!isNonEmptyString(item.id)) {
            errors.push(`choices[${i}].id 必須為非空字串`);
            return;
        }
        if (seen.has(item.id)) {
            errors.push(`choices 的 id「${item.id}」重複`);
            return;
        }
        if (!isNonEmptyString(item.label)) {
            errors.push(`choices[${i}].label 必須為非空字串`);
            return;
        }
        const before = errors.length;
        const effects = parseEffects(item.effects, `choices[${i}].effects`, errors);
        if (errors.length !== before) {
            return;
        }
        seen.add(item.id);
        out.push({ id: item.id, label: item.label, effects });
    });
    return out;
}

/** 驗證單一事件；通過回傳事件定義，否則回傳錯誤清單。 */
export function parseFactionEvent(
    raw: unknown,
    takenIds: ReadonlySet<string> = new Set(),
): { ok: true; event: FactionEventDef } | { ok: false; id: string | null; errors: string[] } {
    if (!isRecord(raw)) {
        return { ok: false, id: null, errors: ['事件必須為物件'] };
    }
    const id = isNonEmptyString(raw.id) ? raw.id : null;
    const errors: string[] = [];
    if (id === null) {
        errors.push('id 必須為非空字串');
    } else if (takenIds.has(id)) {
        errors.push(`id「${id}」重複`);
    }
    if (!isLayer(raw.layer)) {
        errors.push(`layer 必須是 ${FACTION_EVENT_LAYERS.join('／')} 之一`);
    }
    if (typeof raw.weight !== 'number' || !Number.isFinite(raw.weight) || raw.weight <= 0) {
        errors.push('weight 必須為正的有限數字');
    }
    if (typeof raw.cooldownSeasons !== 'number' || !Number.isInteger(raw.cooldownSeasons) || raw.cooldownSeasons < 0) {
        errors.push('cooldownSeasons 必須為非負整數');
    }
    const triggers = parseTriggers(raw.triggers ?? [], errors);
    const effects = parseEffects(raw.effects ?? [], 'effects', errors);
    const choices = parseChoices(raw.choices, errors);
    if (errors.length > 0 || id === null || !isLayer(raw.layer)) {
        return { ok: false, id, errors };
    }
    return {
        ok: true,
        event: {
            id,
            layer: raw.layer,
            triggers,
            weight: raw.weight as number,
            cooldownSeasons: raw.cooldownSeasons as number,
            effects,
            choices,
        },
    };
}

/**
 * 讀取事件池原始資料。逐筆驗證，格式錯誤的事件被拒並記錄原因；其餘事件照常保留。
 */
export function loadFactionEventPool(raw: unknown): FactionEventPoolLoadResult {
    if (!isRecord(raw)) {
        return { events: [], rejected: [], topLevelErrors: ['事件池必須為物件'] };
    }
    if (!Array.isArray(raw.events)) {
        return { events: [], rejected: [], topLevelErrors: ['缺少 events 陣列'] };
    }
    const events: FactionEventDef[] = [];
    const rejected: FactionEventRejection[] = [];
    const taken = new Set<string>();
    raw.events.forEach((item, index) => {
        const result = parseFactionEvent(item, taken);
        if (result.ok) {
            taken.add(result.event.id);
            events.push(result.event);
        } else {
            rejected.push({ index, id: result.id, errors: result.errors });
        }
    });
    return { events, rejected, topLevelErrors: [] };
}

/** 態度是否滿足事件所有觸發條件。 */
export function isFactionEventTriggered(event: FactionEventDef, attitude: FactionAttitude): boolean {
    return event.triggers.every((t) => {
        const value = attitude[t.axis];
        if (t.min !== undefined && value < t.min) {
            return false;
        }
        if (t.max !== undefined && value > t.max) {
            return false;
        }
        return true;
    });
}

/** 是否仍在冷卻中。從未出現過的事件不在冷卻中。 */
export function isFactionEventCoolingDown(
    event: FactionEventDef,
    currentSeason: number,
    lastFiredSeason: number | undefined,
): boolean {
    if (lastFiredSeason === undefined) {
        return false;
    }
    return currentSeason - lastFiredSeason < event.cooldownSeasons;
}

/**
 * 依權重抽選一個可出現的事件：需滿足觸發條件且不在冷卻中。
 * 沒有可選事件時回傳 null。rng 回傳 [0,1)。
 */
export function selectFactionEvent(
    events: readonly FactionEventDef[],
    attitude: FactionAttitude,
    currentSeason: number,
    lastFiredSeasons: Readonly<Record<string, number>>,
    rng: () => number,
): FactionEventDef | null {
    const eligible = events.filter(
        (e) =>
            isFactionEventTriggered(e, attitude) &&
            !isFactionEventCoolingDown(e, currentSeason, lastFiredSeasons[e.id]),
    );
    const total = eligible.reduce((sum, e) => sum + e.weight, 0);
    if (eligible.length === 0 || total <= 0) {
        return null;
    }
    const roll = Math.min(Math.max(rng(), 0), 1 - Number.EPSILON) * total;
    let acc = 0;
    for (const event of eligible) {
        acc += event.weight;
        if (roll < acc) {
            return event;
        }
    }
    return eligible[eligible.length - 1];
}

/** 依序套用效果到態度（經 F01 的 applyAttitudeDelta，含上下限）。不修改輸入。 */
export function applyFactionEffects(
    attitude: FactionAttitude,
    effects: readonly FactionEventEffect[],
): AttitudeUpdateResult {
    let current = attitude;
    const changes: AttitudeUpdateResult['changes'][number][] = [];
    for (const effect of effects) {
        const step = applyAttitudeDelta(current, effect.axis, effect.delta);
        current = step.attitude;
        changes.push(...step.changes);
    }
    return { attitude: current, changes };
}

/**
 * 結算事件：choiceId 省略時套用事件預設效果；指定時套用該介入選項。
 * 找不到該選項時回傳 null，不改態度。
 */
export function resolveFactionEvent(
    attitude: FactionAttitude,
    event: FactionEventDef,
    choiceId?: string,
): AttitudeUpdateResult | null {
    if (choiceId === undefined) {
        return applyFactionEffects(attitude, event.effects);
    }
    const choice = event.choices.find((c) => c.id === choiceId);
    if (!choice) {
        return null;
    }
    return applyFactionEffects(attitude, choice.effects);
}
