/**
 * 學府「賭一把」事件選項（純函式，不依賴 cc，未接畫面）。
 *
 * - 事件池：assets/resources/data/academy-gamble-options.json。每則事件兩個選項：
 *   safe（安全選項，必定結果）與 gamble（賭一把，依 bigSuccessPercent 的機率分成大成功或失敗）。
 * - 亂數：沿用學府防 SL 的確定性 PRNG（AcademyRng），同一種子重播必得同一結果。
 * - 數值夾限（精力／心情上下限）由引擎負責，本檔只回傳原始效果。
 */
import gambleJson from '../../../../resources/data/academy-gamble-options.json';
import { AcademyRng } from './AcademyDeterministicRng';

export type GambleOutcome = 'bigSuccess' | 'failure';

export interface GambleEffects {
    readonly growth: number;
    readonly mood: number;
    readonly energy: number;
    readonly injured: boolean;
}

export interface GambleBranch {
    readonly resultKey: string;
    readonly effects: GambleEffects;
}

export interface GambleSafeOption {
    readonly labelKey: string;
    readonly resultKey: string;
    readonly effects: GambleEffects;
}

export interface GambleRiskOption {
    readonly labelKey: string;
    /** 大成功機率（整數百分比，1～99） */
    readonly bigSuccessPercent: number;
    readonly bigSuccess: GambleBranch;
    readonly failure: GambleBranch;
}

export interface AcademyGambleEvent {
    readonly id: string;
    readonly titleKey: string;
    readonly lineKey: string;
    readonly safe: GambleSafeOption;
    readonly gamble: GambleRiskOption;
}

export interface GambleResolution {
    readonly outcome: GambleOutcome;
    readonly resultKey: string;
    readonly effects: GambleEffects;
    readonly bigSuccessPercent: number;
}

const GROWTH_RANGE: readonly [number, number] = [0, 6];
const STAT_RANGE: readonly [number, number] = [-20, 20];

function requireString(value: unknown, where: string): string {
    if (typeof value !== 'string' || value.length === 0) {
        throw new Error(`academy gamble: ${where} must be a non-empty string`);
    }
    return value;
}

function requireInt(value: unknown, range: readonly [number, number], where: string): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < range[0] || value > range[1]) {
        throw new Error(`academy gamble: ${where} must be an integer in [${range[0]}, ${range[1]}]`);
    }
    return value;
}

function parseEffects(raw: unknown, where: string): GambleEffects {
    const e = raw as Partial<GambleEffects> | undefined;
    if (typeof e !== 'object' || e === null) throw new Error(`academy gamble: ${where} effects missing`);
    if (typeof e.injured !== 'boolean') throw new Error(`academy gamble: ${where} injured must be boolean`);
    return {
        growth: requireInt(e.growth, GROWTH_RANGE, `${where}.growth`),
        mood: requireInt(e.mood, STAT_RANGE, `${where}.mood`),
        energy: requireInt(e.energy, STAT_RANGE, `${where}.energy`),
        injured: e.injured,
    };
}

function parseBranch(raw: unknown, where: string): GambleBranch {
    const b = raw as { resultKey?: unknown; effects?: unknown } | undefined;
    if (typeof b !== 'object' || b === null) throw new Error(`academy gamble: ${where} branch missing`);
    return {
        resultKey: requireString(b.resultKey, `${where}.resultKey`),
        effects: parseEffects(b.effects, where),
    };
}

/** 把 JSON 轉成強型別事件表；格式錯誤直接丟錯，不靜默略過。 */
export function parseGambleEvents(raw: unknown): readonly AcademyGambleEvent[] {
    const list = (raw as { events?: unknown } | undefined)?.events;
    if (!Array.isArray(list) || list.length === 0) throw new Error('academy gamble: events must be a non-empty array');
    const seen = new Set<string>();
    return list.map((entry) => {
        const ev = entry as Record<string, unknown>;
        const id = requireString(ev.id, 'event.id');
        if (seen.has(id)) throw new Error(`academy gamble: duplicate id "${id}"`);
        seen.add(id);
        const where = `event "${id}"`;
        const safe = ev.safe as Record<string, unknown> | undefined;
        const gamble = ev.gamble as Record<string, unknown> | undefined;
        if (!safe || !gamble) throw new Error(`academy gamble: ${where} needs safe and gamble options`);
        const percent = gamble.bigSuccessPercent;
        if (typeof percent !== 'number' || !Number.isInteger(percent) || percent < 1 || percent > 99) {
            throw new Error(`academy gamble: ${where} bigSuccessPercent must be an integer in [1, 99]`);
        }
        return {
            id,
            titleKey: requireString(ev.titleKey, `${where}.titleKey`),
            lineKey: requireString(ev.lineKey, `${where}.lineKey`),
            safe: {
                labelKey: requireString(safe.labelKey, `${where}.safe.labelKey`),
                resultKey: requireString(safe.resultKey, `${where}.safe.resultKey`),
                effects: parseEffects(safe.effects, `${where}.safe`),
            },
            gamble: {
                labelKey: requireString(gamble.labelKey, `${where}.gamble.labelKey`),
                bigSuccessPercent: percent,
                bigSuccess: parseBranch(gamble.bigSuccess, `${where}.gamble.bigSuccess`),
                failure: parseBranch(gamble.failure, `${where}.gamble.failure`),
            },
        };
    });
}

const EVENTS: readonly AcademyGambleEvent[] = parseGambleEvents(gambleJson);

/** 全部賭一把事件（已驗格式） */
export function listGambleEvents(): readonly AcademyGambleEvent[] {
    return EVENTS;
}

export function getGambleEvent(id: string): AcademyGambleEvent {
    const found = EVENTS.find((e) => e.id === id);
    if (!found) throw new Error(`academy gamble: unknown event "${id}"`);
    return found;
}

/** 安全選項：不走亂數，結果固定。 */
export function resolveSafeOption(event: AcademyGambleEvent): GambleSafeOption {
    return event.safe;
}

/**
 * 賭一把：以 64 字元小寫 hex 種子決定大成功或失敗。
 * 同事件同種子必得同結果；機率 = bigSuccessPercent／100。
 */
export function resolveGamble(event: AcademyGambleEvent, seedHex: string): GambleResolution {
    const rng = new AcademyRng(seedHex);
    const percent = event.gamble.bigSuccessPercent;
    const big = rng.chance(percent, 100, `gamble-${event.id}`);
    const branch = big ? event.gamble.bigSuccess : event.gamble.failure;
    return {
        outcome: big ? 'bigSuccess' : 'failure',
        resultKey: branch.resultKey,
        effects: branch.effects,
        bigSuccessPercent: percent,
    };
}

/** 賭一把結果旁白的語系鍵（#4127）；依結果取，缺資料回空陣列。畫面用回合數挑一句，同回合固定 */
export function gambleNarrationKeys(outcome: GambleOutcome): readonly string[] {
    const n = (gambleJson as { narration?: Partial<Record<GambleOutcome, unknown>> }).narration?.[outcome];
    return Array.isArray(n) ? n.filter((k): k is string => typeof k === 'string') : [];
}
