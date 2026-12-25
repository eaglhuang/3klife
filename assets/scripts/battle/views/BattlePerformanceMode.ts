// @spec-source → 主戰場UI規格書.md (doc_ui_0001)
/**
 * BattlePerformanceMode.ts — 戰鬥演出模式的判斷規則
 *
 * 只讀戰鬥結果，不寫回任何戰鬥資料、不用亂數，所以不可能影響傷害與勝負。
 * 節點淡出、鏡頭、氣泡由畫面層照這裡的答案去做；總開關預設關閉，畫面定案才打開。
 */
export const BATTLE_PERFORMANCE_RULES = {
    enabled: false,
    /** 輪到玩家時，介面要在這個秒數內全部回來 */
    hudReturnSec: 0.3,
    /** 每回合最多拉近幾次 */
    maxZoomsPerTurn: 2,
    zoomHoldSec: 0.9,
    shoutSec: 1.5,
    shoutMaxChars: 14,
} as const;

export type HudPart = 'city' | 'turn' | 'speed' | 'skip' | 'resource' | 'intel' | 'lead' | 'troopCards' | 'actions' | 'menu' | 'recenter';
/** 演出中仍要看得到的：雙方兵力、回合、加速、跳過 */
const KEPT_PARTS: readonly HudPart[] = ['city', 'turn', 'speed', 'skip'];

export interface PerformanceView { readonly enabled: boolean; readonly isAdvancingTurn: boolean; readonly needsPlayer: boolean }

/** 是否在演出中：回合推進中，而且沒有單挑接受／拒絕這類要玩家決定的畫面 */
export function isPerforming(v: PerformanceView): boolean {
    return v.enabled && v.isAdvancingTurn && !v.needsPlayer;
}

export function isHudPartVisible(part: HudPart, v: PerformanceView): boolean {
    return !isPerforming(v) || KEPT_PARTS.indexOf(part) >= 0;
}

export interface ZoomRequest { readonly bigMove: boolean; readonly zoomsUsed: number; readonly speed: number; readonly allowed: boolean }

/** 要拉近幾秒；0＝不拉近。小招不拉，每回合有上限，加速時等比縮短，設定可關 */
export function zoomSeconds(r: ZoomRequest): number {
    if (!r.allowed || !r.bigMove || r.zoomsUsed >= BATTLE_PERFORMANCE_RULES.maxZoomsPerTurn) return 0;
    return BATTLE_PERFORMANCE_RULES.zoomHoldSec / Math.max(1, r.speed);
}

export type ShoutMood = 'grief' | 'anger' | 'pride' | 'defiant';
export interface BattleMoment { readonly allyFell: boolean; readonly troopsLostRatio: number; readonly killed: boolean; readonly cityHpRatio: number }

/** 同時發生多件事時，悲傷最優先：隊友倒下時不能出現得意的話 */
export function shoutMood(m: BattleMoment): ShoutMood | null {
    if (m.allyFell) return 'grief';
    if (m.troopsLostRatio >= 0.5) return 'anger';
    if (m.cityHpRatio <= 0.3) return 'defiant';
    return m.killed ? 'pride' : null;
}

export interface ShoutState { readonly lastSpeakerId: string | null; readonly busyUntilSec: number }

/** 可以喊就回傳新的狀態，不行回傳 null（一次一句、同一人不連講、太長不講） */
export function tryShout(state: ShoutState, speakerId: string, line: string, nowSec: number): ShoutState | null {
    if (nowSec < state.busyUntilSec || speakerId === state.lastSpeakerId) return null;
    const length = Array.from(line).length;
    if (length === 0 || length > BATTLE_PERFORMANCE_RULES.shoutMaxChars) return null;
    return { lastSpeakerId: speakerId, busyUntilSec: nowSec + BATTLE_PERFORMANCE_RULES.shoutSec };
}
