/**
 * 諸侯事件與戰報的接口型別（純型別＋常數，未接真資料）。
 *
 * 來源（雲端分支 origin/cloud/F-conquest，型別只在 patch 裡、未進本樹，本檔是逐字抄需要的欄位名）：
 * - docs/patches/lord-world-rules-1228a-2-executor.patch → WorldRules.ts 的 WorldEventKind、LordWorldEvent
 * - docs/patches/lord-world-rules-1228a-3-state-tests.patch → WorldTruth.ts 的 WorldCity、WorldWarOutcome、WorldWarRound、WorldWar；WorldState.ts 的 PLAYER_LORD_ID
 *
 * 之後：接真資料時把本檔刪掉，改從 shared/lords/WorldRules、WorldTruth、WorldState import。
 * 欄位名若雲端改了，以雲端為準。
 */

export const PLAYER_LORD_ID = 'player';

export type WorldEventKind =
    | 'warDeclared' | 'battle' | 'stalemate' | 'cityCaptured' | 'warEnded' | 'aid' | 'alliance' | 'allianceBroken'
    | 'gift' | 'envoy' | 'work' | 'officerCaptured' | 'officerDied' | 'succession' | 'lordFell';

export type WorldWarOutcome = 'captured' | 'repelled' | 'withdrawn' | 'peace' | 'lordFell';

/** 本季真的發生的事；戰報與城主轉移只讀這份 */
export interface LordWorldEvent {
    readonly season: number;
    readonly kind: WorldEventKind;
    readonly lordId: string;
    readonly targetLordId?: string;
    readonly cityId?: string;
    readonly warId?: string;
    readonly officerId?: string;
    readonly outcome?: WorldWarOutcome;
}

/** 一座城；ownerId 是勢力 id、'player' 或 ''（無主） */
export interface WorldCity {
    readonly ownerId: string;
    readonly garrison: number;
}

export interface WorldWarRound {
    readonly season: number;
    readonly attackerLoss: number;
    readonly defenderLoss: number;
}

/** 戰事只取戰報要用的欄位；rounds 最多留 maxRounds 筆 */
export interface WorldWar {
    readonly warId: string;
    readonly attackerId: string;
    readonly defenderId: string;
    readonly cityId: string;
    readonly startSeason: number;
    readonly rounds: readonly WorldWarRound[];
    readonly outcome?: WorldWarOutcome;
}
