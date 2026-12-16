// @spec-source → 領地治理系統 §E 自動治理；內政新畫面設計（PROG-2-12384，使用者裁決 2026-12-16）
/**
 * DomesticAdvice — 自動治理開著時，主事舉手建議「這季做哪一項」。純邏輯，不依賴 cc。
 *
 * 只決定建議，不入帳、不存檔。已達上限的資源不建議。
 *
 * Unity 對照：像一個 static 的決策函式，由畫面與換季流程共用，兩邊不會講不同的答案。
 */
import { DOMESTIC_TASK_IDS, DOMESTIC_TASK_OUTPUT, DomesticCaps, DomesticStock, DomesticTaskId } from './DomesticTasks';
import { DEFAULT_DOMESTIC_UX, DomesticAdviceTuning } from './DomesticGovernorView';

/** food1／troops1＝快見底、food2／troops2＝不太夠、gold＝不夠擴建太守府、fame＝都不缺 */
export type DomesticAdviceReason = 'food1' | 'troops1' | 'food2' | 'troops2' | 'gold' | 'fame';

export interface DomesticAdviceInput {
    stock: Readonly<DomesticStock>;
    caps: DomesticCaps;
    /** 下一級太守府要的黃金；已滿級為 null */
    upgradeGold: number | null;
    /** 各工作這季實際會產出多少（含主事、縣令、事件） */
    outputOf: (task: DomesticTaskId) => number;
    /** 本季事件倍率；小於 1 表示遇到壞事 */
    multiplierOf?: (task: DomesticTaskId) => number;
    /** 這項工作現在不能做（例如黃金沒地方入帳） */
    unavailable?: (task: DomesticTaskId) => boolean;
}

export interface DomesticAdvicePick {
    task: DomesticTaskId;
    reason: DomesticAdviceReason;
}

/** 這項工作產的資源是否已滿（做了會 +0） */
export function isDomesticTaskFull(task: DomesticTaskId, stock: Readonly<DomesticStock>, caps: DomesticCaps): boolean {
    const resource = DOMESTIC_TASK_OUTPUT[task].resource;
    return stock[resource] >= caps[resource];
}

/** 這季建議做哪一項；全部都滿或不能做時回 null */
export function adviseDomesticTask(input: DomesticAdviceInput, tuning: Readonly<DomesticAdviceTuning> = DEFAULT_DOMESTIC_UX.advice): DomesticAdvicePick | null {
    const { stock, caps, upgradeGold, outputOf } = input;
    const goldTask: DomesticTaskId = outputOf('scouting') > outputOf('commerce') ? 'scouting' : 'commerce';
    const wants: Array<DomesticAdvicePick & { rank: number }> = [];
    const want = (task: DomesticTaskId, reason: DomesticAdviceReason, rank: number): void => {
        if (isDomesticTaskFull(task, stock, caps) || input.unavailable?.(task)) return;
        // 遇到蝗災這類壞事就往後排一級；糧草快見底時照做
        const hurt = reason !== 'food1' && (input.multiplierOf?.(task) ?? 1) < 1;
        wants.push({ task, reason, rank: rank + (hurt ? 1 : 0) });
    };
    if (stock.food < tuning.foodUrgent) want('farming', 'food1', 0);
    else if (stock.food < tuning.foodWant) want('farming', 'food2', 1);
    if (stock.cityTroops < tuning.troopsUrgent) want('arms', 'troops1', 0);
    else if (stock.cityTroops < tuning.troopsWant) want('arms', 'troops2', 1);
    if (upgradeGold !== null && stock.gold < upgradeGold) want(goldTask, 'gold', 2);
    want('diplomacy', 'fame', 3);
    // 名聲也滿了才走到這裡：黃金永遠用得到
    want(goldTask, 'gold', 5);
    let best: (typeof wants)[number] | null = null;
    for (const item of wants) if (!best || item.rank < best.rank) best = item;
    return best ? { task: best.task, reason: best.reason } : null;
}

/** 這季輪到哪一格的主事舉手：在位者照格子順序、依季數輪流；沒人在位回 null */
export function domesticRaiserTask(season: number, isSeated: (task: DomesticTaskId) => boolean): DomesticTaskId | null {
    const seated = DOMESTIC_TASK_IDS.filter(isSeated);
    return seated.length > 0 ? seated[Math.max(0, Math.floor(season)) % seated.length] : null;
}
