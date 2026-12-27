/**
 * DuelThrowInvite.ts — 丟擲抽到單挑邀約時的資格與選手組裝（純邏輯，不依賴 cc，不含中文）
 *
 * 丟擲路徑不走 InteractionQuota，而是用「每武將每季次數」（duelByGeneral）與輕傷（lightInjury）擋邀約；
 * 認真單挑輸了記輕傷由呼叫端在結算後寫入（見 LifeThrowSave.recordLightInjury）。
 * 文字鍵由呼叫端用 i18n 取字；這裡只回傳鍵。
 */
import { checkDuelInvite, duelRemainingOf, duelsThisQuarterOf, type DuelBlockReason, type DuelInviteCheck } from './DuelInvite';
import { isLightInjured, type LifeThrowSave } from '../throw/LifeThrowSave';
import type { DuelFighter, DuelMode } from '../../../shared/presentation/duel/DuelTypes';

export interface ThrowDuelCheckInput {
    save: LifeThrowSave;
    season: number;
    mode: DuelMode;
    atArena: boolean;
    /** 邀約者（丟的人）真實 id 與真實年齡 */
    inviterAge: number;
    /** 被邀者（被丟的人）真實 id 與真實年齡 */
    targetId: string;
    targetAge: number;
}

/** 丟擲單挑的資格檢查：被邀者的輕傷與本季次數從存檔讀；年齡由呼叫端傳真實年齡 */
export function checkThrowDuel(input: ThrowDuelCheckInput): DuelInviteCheck {
    const injury = isLightInjured(input.save, input.targetId, input.season) ? 'light' : 'none';
    return checkDuelInvite({
        id: input.targetId,
        injury,
        duelsThisQuarter: duelsThisQuarterOf(input.save, input.targetId, input.season),
        isRival: false,
        age: input.targetAge,
        inviterAge: input.inviterAge,
    }, input.mode, input.atArena);
}

/** 本季還能跟這位武將單挑幾次（給確認框顯示） */
export function throwDuelRemaining(save: LifeThrowSave, targetId: string, season: number): number {
    return duelRemainingOf(save, targetId, season);
}

/** 資格不通過的原因 → i18n 鍵（呼叫端給中文後備） */
export const THROW_DUEL_BLOCK_KEYS: Readonly<Record<DuelBlockReason, string>> = {
    unavailable: 'life.duel.block.unavailable',
    severeInjured: 'life.duel.block.severeInjured',
    underage: 'life.duel.block.underage',
    quarterCap: 'life.duel.block.quarterCap',
    notRival: 'life.duel.block.generic',
    needPurchase: 'life.duel.block.generic',
    capReached: 'life.duel.block.generic',
};

/** 組裝單挑選手：武力＝str、智力＝int（缺值給 50）；輕傷中屬性由 DuelSim 的 injury 處理，這裡只帶傷勢等級 */
export function throwDuelFighter(id: string, stats: { str?: number; int?: number } | undefined, lightInjured: boolean): DuelFighter {
    return {
        id,
        force: stats?.str ?? 50,
        intellect: stats?.int ?? 50,
        injury: lightInjured ? 'light' : 'none',
    };
}
