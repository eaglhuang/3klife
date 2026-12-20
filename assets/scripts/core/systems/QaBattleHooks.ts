// @spec-source → docs/battle-entry-unification-checklist.md（網頁 QA 直進戰場，PROG-2-11842）
/**
 * QaBattleHooks — `?qaBattle=1` 專用的戰場 QA 掛鉤（純邏輯，不依賴 cc）。
 *
 * 目的：批次截圖時戰場沒有部隊，甄姬奧義、騎兵放招、各攻擊風格受擊特效、武將陣亡爆炸都觸發不了。
 * 這裡提供一組掛在 globalThis 的函式，讓 QA 腳本直接生成雙方部隊並觸發表現層。
 *
 * 規則：
 * - 只有網址帶 qaBattle=1（或 true）才掛；正式遊玩一個都不掛（installQaBattleHooks 回空陣列）。
 * - 掛鉤只呼叫既有的生成／表現路徑，不改任何戰鬥規則與數值。
 *
 * Unity 對照：像 Editor 專用的 [ContextMenu] 測試函式，Release 版不編進去。
 */

/** 掛鉤名稱（單一出處，測試與文件共用） */
export const QA_BATTLE_HOOK_NAMES = [
    '__qaSpawnArmies',
    '__qaListUnits',
    '__qaCastUltimate',
    '__qaHitUnit',
    '__qaKillUnit',
    '__qaCastUnit',
    '__qaForceDuel',
    '__qaUseWeatherItem',
    '__qaSetFeatsOpen',
    '__qaAppendLog',
    '__qaShowTurnTip',
    '__qaDefeatGeneral',
    '__qaAllyAidState',
    '__qaApplyBuffs',
    '__qaHealAllies',
    '__qaCritHit',
    '__qaSpawnGeneral',
    '__qaSetMainGeneral',
] as const;

export type QaHookFaction = 'player' | 'enemy';

/** 受擊風格（對應 AttackStyle；generic 走預設命中特效） */
export const QA_HIT_STYLES = ['slash', 'thrust', 'bow', 'shield', 'charge', 'generic'] as const;
export type QaHitStyle = (typeof QA_HIT_STYLES)[number];

export interface QaArmySlot {
    faction: QaHookFaction;
    /** 戰場兵種代號（cavalry／infantry／shield／archer／pikeman…） */
    troop: string;
    lane: number;
    depth: number;
}

/**
 * 預設雙方陣容：我方五路各一種（含騎兵），敵方對面同路各一種（含騎兵）。
 * 我方放在 depth 1～2，敵方放在 depth 5～6，避免與部署格（depth 0）和彼此重疊。
 */
export const QA_DEFAULT_ARMY: readonly QaArmySlot[] = [
    { faction: 'player', troop: 'cavalry', lane: 0, depth: 1 },
    { faction: 'player', troop: 'infantry', lane: 1, depth: 1 },
    { faction: 'player', troop: 'shield', lane: 2, depth: 1 },
    { faction: 'player', troop: 'archer', lane: 3, depth: 1 },
    { faction: 'player', troop: 'pikeman', lane: 4, depth: 1 },
    { faction: 'enemy', troop: 'cavalry', lane: 0, depth: 6 },
    { faction: 'enemy', troop: 'infantry', lane: 1, depth: 6 },
    { faction: 'enemy', troop: 'shield', lane: 2, depth: 6 },
    { faction: 'enemy', troop: 'archer', lane: 3, depth: 6 },
    { faction: 'enemy', troop: 'pikeman', lane: 4, depth: 6 },
];

/** 網址是否帶 qaBattle=1／true */
export function isQaBattleSearch(search: string | null | undefined): boolean {
    if (!search) return false;
    try {
        const flag = new URLSearchParams(search).get('qaBattle');
        return flag === '1' || flag === 'true';
    } catch {
        return false;
    }
}

/** 整理 __qaSpawnArmies 的參數：沒給用預設陣容；給了就過濾掉格式不對的項目（不丟例外） */
export function normalizeQaArmyPlan(raw: unknown): QaArmySlot[] {
    if (!Array.isArray(raw)) return QA_DEFAULT_ARMY.map((slot) => ({ ...slot }));
    const out: QaArmySlot[] = [];
    for (const item of raw) {
        const slot = item as Partial<QaArmySlot> | null;
        if (!slot || typeof slot !== 'object') continue;
        if (slot.faction !== 'player' && slot.faction !== 'enemy') continue;
        if (typeof slot.troop !== 'string' || slot.troop.length === 0) continue;
        const lane = Number(slot.lane);
        const depth = Number(slot.depth);
        if (!Number.isInteger(lane) || !Number.isInteger(depth)) continue;
        out.push({ faction: slot.faction, troop: slot.troop, lane, depth });
    }
    return out;
}

/** 受擊風格字串轉成合法值；不認得的回 null */
export function normalizeQaHitStyle(raw: unknown): QaHitStyle | null {
    return (QA_HIT_STYLES as readonly string[]).includes(raw as string) ? (raw as QaHitStyle) : null;
}

/** 陣營字串轉成合法值；缺省 player，不認得回 null */
export function normalizeQaFaction(raw: unknown): QaHookFaction | null {
    if (raw === undefined || raw === null || raw === '') return 'player';
    return raw === 'player' || raw === 'enemy' ? raw : null;
}

/** 場景端提供的實作；每個只走既有生成／表現路徑 */
export interface QaBattleHookHandlers {
    /** 生成單一部隊，回部隊 id；失敗（格子被佔、戰場未就緒）回 null */
    spawnTroop(faction: QaHookFaction, troop: string, lane: number, depth: number): string | null;
    listUnits(): unknown;
    /** 以指定武將代號放奧義的表現（特效鍵由代號推出，effectKey 可強制指定） */
    castUltimate(generalId: string, faction: QaHookFaction, effectKey?: string): string | null;
    hitUnit(unitId: string, style: QaHitStyle): boolean;
    killUnit(unitId: string): boolean;
    castUnit(unitId: string): boolean;
    /** 強制發起一場將領單挑（走正式單挑流程，回結果字串，如 ok／battle-locked） */
    forceDuel(): string;
    /** 使用天氣道具（走正式道具流程）；回 ok、ALREADY_USED 或 unknown-item */
    useWeatherItem(item: string): string;
    /** 強制展開（true）或收起（false）戰功清單；沒有題目時回 false */
    setFeatsOpen(open: boolean): boolean;
    /** 直接寫一行戰報（走正式戰報路徑，會合併連續相同行） */
    appendLog(text: string): boolean;
    /** 以指定回合跑早期提示排程，有新提示就顯示（例如第 4 回合城寨提示） */
    showTurnTip(turn: number): boolean;
    /** 把指定主將真的打到陣亡（走正式陣亡結算，不只播演出） */
    defeatGeneral(unitId: string): boolean;
    /** 盟軍援兵診斷（到場與否、狀態、盟軍列節點）；沒有盟軍回 null。QA 用 ?qaAllyAid=武將名 注入待命盟軍 */
    allyAidState(): unknown;
    /** 同一單位一次獲得 count 個狀態，回實際獲得數 */
    applyBuffs(unitId: string, count: number): number;
    /** 我方存活單位各回復 amount，回治療人數 */
    healAllies(amount: number): number;
    /** 指定單位受暴擊傷害，回是否成功 */
    critHit(unitId: string, damage: number): boolean;
    /** 在我方（player）或敵方（enemy）放一名武將單位，generalId 缺省為趙雲（我方）／呂布（敵方）；回 unitId，失敗回 null */
    spawnGeneral(side: 'player' | 'enemy', generalId: string | undefined): Promise<string | null>;
    /** 把某陣營的主將換成指定武將（只換素材與數值，血量／SP 沿用），回是否成功；供實點新武將外觀 */
    setMainGeneral(side: 'player' | 'enemy', generalId: string): Promise<boolean>;
}

/**
 * 只在 qaBattle 模式把掛鉤掛到 target（通常是 globalThis）。回傳實際掛上的名稱；
 * 非 QA 模式回空陣列且完全不碰 target。
 */
export function installQaBattleHooks(
    target: Record<string, unknown>,
    search: string | null | undefined,
    handlers: QaBattleHookHandlers,
): string[] {
    if (!isQaBattleSearch(search)) return [];

    target.__qaSpawnArmies = (plan?: unknown) => {
        const spawned: Array<{ id: string | null; faction: QaHookFaction; troop: string; lane: number; depth: number }> = [];
        for (const slot of normalizeQaArmyPlan(plan)) {
            spawned.push({ ...slot, id: handlers.spawnTroop(slot.faction, slot.troop, slot.lane, slot.depth) });
        }
        return spawned;
    };
    target.__qaListUnits = () => handlers.listUnits();
    target.__qaCastUltimate = (generalId?: unknown, faction?: unknown, effectKey?: unknown) => {
        const side = normalizeQaFaction(faction);
        if (typeof generalId !== 'string' || !generalId || !side) return null;
        return handlers.castUltimate(generalId, side, typeof effectKey === 'string' && effectKey ? effectKey : undefined);
    };
    target.__qaHitUnit = (unitId?: unknown, style?: unknown) => {
        const hitStyle = normalizeQaHitStyle(style ?? 'generic');
        if (typeof unitId !== 'string' || !unitId || !hitStyle) return false;
        return handlers.hitUnit(unitId, hitStyle);
    };
    target.__qaKillUnit = (unitId?: unknown) => (typeof unitId === 'string' && unitId ? handlers.killUnit(unitId) : false);
    target.__qaCastUnit = (unitId?: unknown) => (typeof unitId === 'string' && unitId ? handlers.castUnit(unitId) : false);
    target.__qaForceDuel = () => handlers.forceDuel();
    target.__qaSetFeatsOpen = (open?: unknown) => handlers.setFeatsOpen(open !== false);
    target.__qaAppendLog = (text?: unknown) => (typeof text === 'string' && text ? handlers.appendLog(text) : false);
    target.__qaShowTurnTip = (turn?: unknown) => (Number.isInteger(turn) && (turn as number) >= 1 ? handlers.showTurnTip(turn as number) : false);
    target.__qaApplyBuffs = (unitId?: unknown, count?: unknown) => (typeof unitId === 'string' && unitId && Number.isInteger(count) && (count as number) > 0 ? handlers.applyBuffs(unitId, count as number) : 0);
    target.__qaHealAllies = (amount?: unknown) => (typeof amount === 'number' && amount > 0 ? handlers.healAllies(amount) : 0);
    target.__qaCritHit = (unitId?: unknown, damage?: unknown) => (typeof unitId === 'string' && unitId && typeof damage === 'number' && damage > 0 ? handlers.critHit(unitId, damage) : false);
    target.__qaSpawnGeneral = (side?: unknown, generalId?: unknown) => (side === 'player' || side === 'enemy' ? handlers.spawnGeneral(side, typeof generalId === 'string' && /^[a-z0-9-]+$/.test(generalId) ? generalId : undefined) : Promise.resolve(null));
    target.__qaSetMainGeneral = (side?: unknown, generalId?: unknown) => ((side === 'player' || side === 'enemy') && typeof generalId === 'string' && /^[a-z0-9-]+$/.test(generalId) ? handlers.setMainGeneral(side, generalId) : Promise.resolve(false));
    target.__qaDefeatGeneral = (unitId?: unknown) => (typeof unitId === 'string' && /^(player|enemy)-general-/.test(unitId) ? handlers.defeatGeneral(unitId) : false);
    target.__qaAllyAidState = () => handlers.allyAidState();
    target.__qaUseWeatherItem = (item?: unknown) => (item === 'wind-prayer' || item === 'rain-charm' ? handlers.useWeatherItem(item) : 'unknown-item');
    return [...QA_BATTLE_HOOK_NAMES];
}

/**
 * 記下本次掛上的 QA 全域掛鉤與其函式／物件本身，離場時交給 releaseQaGlobals 判斷歸屬。
 * 只記錄目前確實存在於 target 的名稱。
 */
export function snapshotQaGlobals(target: Record<string, unknown>, names: readonly string[]): Map<string, unknown> {
    const owned = new Map<string, unknown>();
    for (const name of names) {
        if (target[name] !== undefined) owned.set(name, target[name]);
    }
    return owned;
}

/**
 * 離場時解除 QA 全域掛鉤。只刪除「仍是本實例掛上去的那個值」的 key：
 * 若別的實例已經覆寫同名 key，不會誤刪。回傳實際刪除的名稱。
 */
export function releaseQaGlobals(target: Record<string, unknown>, owned: Map<string, unknown>): string[] {
    const removed: string[] = [];
    owned.forEach((value, name) => {
        if (target[name] === value) {
            delete target[name];
            removed.push(name);
        }
    });
    owned.clear();
    return removed;
}

/** 網址是否開啟出征編制 QA 掛鉤（?qaSortie=1）；只有這時大廳才會掛 __qaOpenSortie */
export function isQaSortieRequested(search: string | null | undefined): boolean {
    if (!search) return false;
    try {
        return new URLSearchParams(search).get('qaSortie') === '1';
    } catch {
        return false;
    }
}

/** 證據用上限：結束回合追蹤陣列最多保留筆數（超過就丟最舊的） */
export const QA_END_TURN_TRACE_LIMIT = 200;
