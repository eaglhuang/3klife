/**
 * FactionSeasonSettle — 每季結算骨架（包 23 M2，P23-F03，PROG-2-10632）
 *
 * 固定順序的季結算管線：事件觸發 → 戰爭推進 → 外交 → 謀略 → 天災人禍 → 劇情 → 小報 → 地圖。
 * M2 預設只實作「事件觸發（人物層）」與「戰爭推進（戰爭層）」，其餘步驟為空操作並標 M4。
 * 季數與年份一律由共用基底的 ISeasonClockPort 取得（K-07），不另造時鐘。
 * 結束時發出 `faction.seasonSettled`（K-05）。
 *
 * 所有數值為 provisional。
 */
import type { ISeasonClockPort, ISharedBaseEventBus } from '../shared-base/SharedBasePorts';
import type { FactionAttitude } from '../shared-base/SharedBaseTypes';
import { decayAttitude } from './FactionRelationModel';
import { selectFactionEvent, type FactionEventDef } from './FactionEventPool';

/** 季結算步驟（固定順序，不可由呼叫端改序）。 */
export const FACTION_SEASON_STEP_ORDER = [
    'eventTrigger',
    'warAdvance',
    'diplomacy',
    'strategy',
    'disaster',
    'story',
    'gazette',
    'map',
] as const;
export type FactionSeasonStep = typeof FACTION_SEASON_STEP_ORDER[number];

/** M2 有預設實作的步驟；其餘為 M4 空操作。 */
export const FACTION_SEASON_M2_STEPS: readonly FactionSeasonStep[] = ['eventTrigger', 'warAdvance'];

export interface FactionSeasonContext {
    readonly season: number;
    readonly year: number;
    /** factionId → 勢力態度（四軸）。 */
    readonly factions: Readonly<Record<string, FactionAttitude>>;
    /** factionId → 本季抽中的人物事件 id。 */
    readonly drawnEvents: Readonly<Record<string, string>>;
}

export type FactionSeasonHandler = (ctx: FactionSeasonContext) => FactionSeasonContext;

export interface FactionSeasonInput {
    readonly factions: Readonly<Record<string, FactionAttitude>>;
    /** factionId → (eventId → 最後出現季)，供冷卻判斷。 */
    readonly lastFiredSeasons?: Readonly<Record<string, Readonly<Record<string, number>>>>;
}

export interface FactionSeasonOptions {
    /** 人物層事件池；未提供則事件觸發步驟只做態度衰減。 */
    readonly eventPool?: readonly FactionEventDef[];
    /** 亂數注入，回傳 [0,1)。 */
    readonly rng?: () => number;
}

export interface FactionSeasonResult {
    readonly season: number;
    readonly year: number;
    readonly factions: Readonly<Record<string, FactionAttitude>>;
    readonly drawnEvents: Readonly<Record<string, string>>;
    readonly ranSteps: readonly FactionSeasonStep[];
    readonly skippedSteps: readonly FactionSeasonStep[];
}

/** 結算所需的共用基底 Port（只取季節時鐘與事件匯流排）。 */
export interface FactionSeasonPorts {
    readonly clock: ISeasonClockPort;
    readonly events: ISharedBaseEventBus;
}

/** 人物層：所有勢力態度衰減一季；有事件池時為各勢力抽一件人物事件（不套用效果，待玩家或後續步驟結算）。 */
function createEventTriggerHandler(input: FactionSeasonInput, options: FactionSeasonOptions): FactionSeasonHandler {
    return (ctx) => {
        const factions: Record<string, FactionAttitude> = {};
        for (const [id, attitude] of Object.entries(ctx.factions)) {
            factions[id] = decayAttitude(attitude, 1);
        }
        const drawnEvents: Record<string, string> = { ...ctx.drawnEvents };
        if (options.eventPool && options.rng) {
            for (const id of Object.keys(factions)) {
                const picked = selectFactionEvent(
                    options.eventPool,
                    factions[id],
                    ctx.season,
                    input.lastFiredSeasons?.[id] ?? {},
                    options.rng,
                );
                if (picked) {
                    drawnEvents[id] = picked.id;
                }
            }
        }
        return { ...ctx, factions, drawnEvents };
    };
}

/** 戰爭層（M2 骨架）：預設不改變狀態；戰爭模型接上後由呼叫端以 handlers 覆寫。 */
const warAdvanceDefault: FactionSeasonHandler = (ctx) => ctx;

/**
 * 執行一季結算。步驟依 FACTION_SEASON_STEP_ORDER 固定執行；
 * handlers 可覆寫任一步驟；未覆寫且非 M2 的步驟記為 skipped（M4 空操作）。
 */
export function settleFactionSeason(
    ports: FactionSeasonPorts,
    input: FactionSeasonInput,
    options: FactionSeasonOptions = {},
    handlers: Partial<Readonly<Record<FactionSeasonStep, FactionSeasonHandler>>> = {},
): FactionSeasonResult {
    const season = ports.clock.currentSeason();
    const year = ports.clock.currentYear();
    const defaults: Partial<Record<FactionSeasonStep, FactionSeasonHandler>> = {
        eventTrigger: createEventTriggerHandler(input, options),
        warAdvance: warAdvanceDefault,
    };

    let ctx: FactionSeasonContext = { season, year, factions: { ...input.factions }, drawnEvents: {} };
    const ranSteps: FactionSeasonStep[] = [];
    const skippedSteps: FactionSeasonStep[] = [];

    for (const step of FACTION_SEASON_STEP_ORDER) {
        const handler = handlers[step] ?? defaults[step];
        if (handler) {
            ctx = handler(ctx);
            ranSteps.push(step);
        } else {
            skippedSteps.push(step);
        }
    }

    ports.events.emit({ type: 'faction.seasonSettled', season, year });

    return {
        season,
        year,
        factions: ctx.factions,
        drawnEvents: ctx.drawnEvents,
        ranSteps,
        skippedSteps,
    };
}
