// @spec-source → 戰果頁新版型（PROG-2-12455）
/**
 * BattleResultWire — 戰果頁新版的獨立開關與資料轉接。開關預設關：舊結算畫面（ResultPopupComposite）不動，
 * 打開後由戰場橋接層改叫 showBattleResult；要退回只要把開關關掉。結算與入帳都不在這裡。
 * 純 TS 的轉接函式不依賴 cc，可單元測試。
 */
import { rewardDestOf, type BattleResultInput, type ResultExpInput, type ResultRewardInput } from './BattleResultModel';

/** 新版戰果頁開關；預設關，戰場組確認資料對照後再開 */
export const BATTLE_RESULT_SWITCH = { enabled: false };

/** 勝利結算已算好的經驗列（對應 VictoryRewards.exp） */
export interface WireExp { generalId: string; name: string; levelAfter: number; gained: number; levelUp: boolean; mvp: boolean; barRatio: number }
/** 勝利結算已算好的獎勵（對應 VictoryRewards.loot；黃金、銀兩、糧草也是一格） */
export interface WireReward { id: string; name: string; qty: number }

export function wireExp(rows: readonly WireExp[]): ResultExpInput[] {
    return rows.map((e) => ({ id: e.generalId, name: e.name, level: e.levelAfter, gain: e.gained, levelUp: e.levelUp, mvp: e.mvp, bar: e.barRatio }));
}

/** 每格獎勵標明放到哪裡；數量寫成 +N，物品寫成 ×N */
export function wireRewards(rows: readonly WireReward[]): ResultRewardInput[] {
    return rows.map((r) => {
        const dest = rewardDestOf(r.id);
        return { id: r.id, label: r.name, value: dest === 'bag' ? `×${r.qty}` : `+${r.qty}`, dest };
    });
}

export function emptyReport(): BattleResultInput['report'] {
    return { goals: [], highlight: null, stats: [], why: '' };
}
