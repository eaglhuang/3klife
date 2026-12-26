/**
 * SeasonShowCycle — 季序呼叫端（PROG-2-12278，純邏輯，不依賴 cc）。
 *
 * 每次換季（GameSession.advanceSeason）依序：SeasonEventGenerator 產生本季事件 → 組成季末演出輸入
 * （ShowScriptInput，帶 seasonIndex）→ 交給 openSeasonShow／buildShowScript。
 * - 狀態（城歸屬、同盟、冷卻）由本物件保管，逐季接續；同一季重複呼叫 step 回同一份結果，不重複推進
 *   （讀檔重播、重複通知都不會讓世界多走一步）。
 * - 季序必須由小到大；跳季（例如 2 → 5）會把中間的季補算，事件只回最後一季。
 * - 沒有呼叫端時完全不運作；GameSession 預設不掛 sink，不改既有行為。
 */
import {
    generateSeasonEvents, initialGenState, type GenCity, type GenRoad, type SeasonEventGenParams, type SeasonEventGenState,
} from './SeasonEventGenerator';
import { generateFrontierRaids, type FrontierRaidParams } from './FrontierRaidEvents';
import type { GradedEvent } from './SeasonShowTypes';
import type { ShowScriptInput } from './SeasonShowStage';

/**
 * 正式遊戲路徑是否播放季末亂數事件（SeasonEventGenerator 易主／攻城／結盟／叛變，以及邊疆部族劫掠）。
 * 預設 false：大地圖演出只演真實紀錄（外交佇列、真實城池），亂數事件不改城旗、不寫世界消息。
 * 要重新啟用亂數事件（僅限開發驗收）時改成 true；亂數程式碼保留，測試與模擬工具仍直接呼叫。
 */
export const SEASON_RANDOM_EVENTS_SHOW = false;

export interface SeasonCycleWorld {
    readonly cities: readonly GenCity[];
    readonly roads: readonly GenRoad[];
    /** 開局城歸屬：城 id → 勢力 id */
    readonly startOwners: Readonly<Record<string, string>>;
}

export interface SeasonCycleStep {
    /** 絕對季序（0 起算） */
    readonly seasonIndex: number;
    readonly graded: GradedEvent[];
    /** 本季流亡的勢力（失去最後一城；不滅國） */
    readonly exiled: string[];
    readonly state: SeasonEventGenState;
}

export interface SeasonCycle {
    /** 最近一次 step 後的狀態 */
    readonly state: SeasonEventGenState;
    /** 下一個尚未產生的季序 */
    readonly nextSeason: number;
    step(seasonIndex: number): SeasonCycleStep;
}

export function createSeasonCycle(opts: {
    world: SeasonCycleWorld; params: SeasonEventGenParams; seed: number; startSeason?: number;
    /** 邊疆部族事件參數（PROG-2-12335）；沒給＝不產生部族事件，行為與以前相同。部族事件只用於演出，不進 state */
    frontier?: FrontierRaidParams;
    /** 不列入攻下與倒戈的城（玩家根據地州） */
    shieldedCityIds?: readonly string[];
    /** 是否產生亂數事件（與邊疆部族劫掠）；預設 true＝舊行為。false 時季只推進序號，事件為空、狀態不變。 */
    randomEvents?: boolean;
}): SeasonCycle {
    const random = opts.randomEvents !== false;
    let state = initialGenState(opts.world.startOwners);
    let next = opts.startSeason ?? 0;
    let last: SeasonCycleStep | null = null;
    let raidSeen = false;
    return {
        get state(): SeasonEventGenState { return state; },
        get nextSeason(): number { return next; },
        step(seasonIndex: number): SeasonCycleStep {
            if (last && last.seasonIndex === seasonIndex) return last;
            if (seasonIndex < next) {
                // 已過的季不重算：回空結果（保持現狀，避免倒退）
                return { seasonIndex, graded: [], exiled: [], state };
            }
            let events: GradedEvent[] = [];
            let exiled: string[] = [];
            for (let s = next; random && s <= seasonIndex; s++) {
                const r = generateSeasonEvents({
                    season: s, seed: opts.seed, cities: opts.world.cities, roads: opts.world.roads, state, params: opts.params,
                    shieldedCityIds: opts.shieldedCityIds,
                });
                state = r.state;
                events = r.events;
                if (opts.frontier) {
                    const raids = generateFrontierRaids({
                        season: s, seed: opts.seed, cities: opts.world.cities, cityOwner: r.state.cityNation, strength: r.strength,
                        otherEventCount: r.events.length, raidSeenSoFar: raidSeen, params: opts.frontier,
                    });
                    if (raids.length > 0) raidSeen = true;
                    events = r.events.concat(raids);
                }
                exiled = r.exiled;
            }
            next = seasonIndex + 1;
            last = { seasonIndex, graded: events, exiled, state };
            return last;
        },
    };
}

/** 把本季事件併進季末演出輸入（帶 seasonIndex）；base 的其他欄位（tuning、傳聞…）原樣保留 */
/** 和開局不同主的城（城 id → 目前勢力）；大地圖還原歸屬用，不含沒變的城。 */
export function changedOwners(start: Readonly<Record<string, string>>, now: Readonly<Record<string, string>>): Record<string, string> {
    const out: Record<string, string> = {};
    Object.keys(now).forEach((c) => { if (now[c] !== start[c]) out[c] = now[c]; });
    return out;
}

export function toShowScriptInput(base: Omit<ShowScriptInput, 'graded' | 'seasonIndex'> & { graded?: GradedEvent[] }, step: SeasonCycleStep): ShowScriptInput {
    return { ...base, graded: (base.graded ?? []).concat(step.graded), seasonIndex: step.seasonIndex };
}

/**
 * 給 GameSession.setSeasonWorldSink 用的接收端：換季時先 step，再把結果交給 onStep（通常是開季末演出）。
 * 例外不外洩：這條旁路出錯不能擋住換季本身。
 */
export function createSeasonCycleSink(cycle: SeasonCycle, onStep: (step: SeasonCycleStep) => void): (ctx: { seasonIndex: number }) => void {
    return (ctx) => {
        try {
            onStep(cycle.step(ctx.seasonIndex));
        } catch {
            /* 旁路失敗不影響換季 */
        }
    };
}
