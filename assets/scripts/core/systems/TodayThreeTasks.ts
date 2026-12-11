// @spec-source → 今天三件事小卡（使用者 12/05 選擇題裁決）；PROG-2-10752
/**
 * TodayThreeTasks — 首年「今天三件事」小卡（純邏輯，不依賴 cc）
 *
 * 職責：第一場戰鬥勝利後解鎖；三件事（推進一季、派一位武將、看一次名冊）各自完成打勾；
 * 三件都做完後小卡不再出現；玩家可手動收起（只收內容，保留標題列）。
 * 不負責：畫面（TodayThreeTasksCard）、事件來源（GameSession.reportTodayThree）、獎勵（本卡不發任何銀兩或道具）。
 *
 * 寫法沿用首年目標清單（Year1Goals.ts）：normalize 防呆、純函式 apply、view 組裝。
 * 只在第 1 年顯示；舊存檔沒有 todayThree 欄位視為全空（未解鎖）。
 */

/** 小卡只在第 1 年出現 */
export const TODAY_THREE_YEAR = 1;

export const TODAY_THREE_TASK_IDS = ['advance_season', 'dispatch_general', 'view_roster'] as const;
export type TodayThreeTaskId = typeof TODAY_THREE_TASK_IDS[number];

export type TodayThreeEvent =
    | { type: 'battle-win' }
    | { type: 'advance-season' }
    | { type: 'dispatch' }
    | { type: 'roster-view' };

export interface TodayThreeState {
    /** 第一場戰鬥勝利後為 true */
    unlocked: boolean;
    /** 已完成的項目（依完成順序，不重複） */
    completed: TodayThreeTaskId[];
    /** 玩家手動收起（只收內容，標題列仍在） */
    collapsed: boolean;
}

export interface TodayThreeTaskDef {
    id: TodayThreeTaskId;
    nameKey: string;
    /** 點該項要去的地方：'season' 代表大廳的下一季按鈕，其餘為大廳功能 id（LobbyActionId 字串） */
    target: string;
}

/** 三件事的定義；順序即畫面順序 */
export const TODAY_THREE_TASKS: readonly TodayThreeTaskDef[] = [
    { id: 'advance_season', nameKey: 'todayThree.task.advance_season', target: 'season' },
    { id: 'dispatch_general', nameKey: 'todayThree.task.dispatch_general', target: 'hallBoard' },
    { id: 'view_roster', nameKey: 'todayThree.task.view_roster', target: 'generalList' },
];

export function createEmptyTodayThreeState(): TodayThreeState {
    return { unlocked: false, completed: [], collapsed: false };
}

export function copyTodayThreeState(state: TodayThreeState): TodayThreeState {
    return { unlocked: state.unlocked, completed: [...state.completed], collapsed: state.collapsed };
}

/** 讀存檔的防呆：格式壞掉或舊存檔缺欄位都視為全空；不認得的項目 id 丟掉 */
export function normalizeTodayThreeState(raw: unknown): TodayThreeState {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return createEmptyTodayThreeState();
    const value = raw as Record<string, unknown>;
    const known = new Set<string>(TODAY_THREE_TASK_IDS);
    const completed: TodayThreeTaskId[] = [];
    if (Array.isArray(value.completed)) {
        for (const item of value.completed) {
            if (typeof item === 'string' && known.has(item) && !completed.includes(item as TodayThreeTaskId)) completed.push(item as TodayThreeTaskId);
        }
    }
    return {
        unlocked: value.unlocked === true,
        completed,
        collapsed: value.collapsed === true,
    };
}

/**
 * 套用一個事件，回傳新狀態與本次新完成的項目。純函式：不改輸入。
 * - battle-win：解鎖小卡（只在第 1 年有效）
 * - 其餘事件：只在第 1 年計入對應項目
 */
export function applyTodayThreeEvent(
    source: TodayThreeState,
    event: TodayThreeEvent,
    currentYear: number,
): { state: TodayThreeState; newlyCompleted: TodayThreeTaskId[] } {
    const state = copyTodayThreeState(source);
    const newlyCompleted: TodayThreeTaskId[] = [];
    if (currentYear !== TODAY_THREE_YEAR) return { state, newlyCompleted };

    if (event.type === 'battle-win') {
        state.unlocked = true;
        return { state, newlyCompleted };
    }

    const taskId = taskIdOfEvent(event.type);
    if (taskId && !state.completed.includes(taskId)) {
        state.completed.push(taskId);
        newlyCompleted.push(taskId);
    }
    return { state, newlyCompleted };
}

function taskIdOfEvent(type: Exclude<TodayThreeEvent['type'], 'battle-win'>): TodayThreeTaskId | null {
    switch (type) {
        case 'advance-season': return 'advance_season';
        case 'dispatch': return 'dispatch_general';
        case 'roster-view': return 'view_roster';
        default: return null;
    }
}

export function setTodayThreeCollapsed(source: TodayThreeState, collapsed: boolean): TodayThreeState {
    return { ...copyTodayThreeState(source), collapsed };
}

export interface TodayThreeItemView {
    id: TodayThreeTaskId;
    nameKey: string;
    target: string;
    done: boolean;
}

export interface TodayThreeView {
    /** 解鎖、在第 1 年、且還有未完成項目才顯示 */
    visible: boolean;
    collapsed: boolean;
    doneCount: number;
    total: number;
    items: TodayThreeItemView[];
}

export function buildTodayThreeView(state: TodayThreeState, currentYear: number): TodayThreeView {
    const items = TODAY_THREE_TASKS.map((def) => ({
        id: def.id,
        nameKey: def.nameKey,
        target: def.target,
        done: state.completed.includes(def.id),
    }));
    const doneCount = items.filter((item) => item.done).length;
    const total = items.length;
    return {
        visible: state.unlocked && currentYear === TODAY_THREE_YEAR && doneCount < total,
        collapsed: state.collapsed,
        doneCount,
        total,
        items,
    };
}
