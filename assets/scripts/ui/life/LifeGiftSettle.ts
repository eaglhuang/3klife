/**
 * LifeGiftSettle — 送禮結算（純邏輯）：扣作品、加好感一律由 giftLifeWork（GameSession）做一次，這裡只挑回話。
 */
import { GIFT_TAGS, type GiftTag } from '../../core/dialogue/GiftReactionService';

export interface LifeGiftResult {
    /** false＝沒送成（傳家寶、作品不在了） */
    ok: boolean;
    delta: number;
    /** 給畫面顯示的一句話（反應台詞／好感數字／失敗說明） */
    line: string;
}

export interface LifeGiftPort {
    gift: (generalId: string, workUid: string) => Promise<{ delta: number; level: number | string; reactionTag: string | null } | null>;
    reaction: (generalId: string, tag: GiftTag, level: any) => Promise<string | null>;
    t: (key: string, ...args: string[]) => string;
    /** 送不成時要講的原因（如含酒作品遇到未成年）；沒有回 null */
    refusal?: (generalId: string, workUid: string) => string | null;
    /** 送出前的確認（每季好感上限）；回 false 就不送、可以重選 */
    confirm?: (generalId: string, workUid: string) => Promise<boolean>;
}

export async function settleLifeGift(port: LifeGiftPort, generalId: string, workUid: string): Promise<LifeGiftResult> {
    const res = await port.gift(generalId, workUid);
    if (!res) return { ok: false, delta: 0, line: port.refusal?.(generalId, workUid) ?? port.t('ui.gift.failed') };
    let line: string | null = null;
    if (res.reactionTag && (GIFT_TAGS as readonly string[]).includes(res.reactionTag)) {
        line = await port.reaction(generalId, res.reactionTag as GiftTag, res.level);
    }
    return { ok: true, delta: res.delta, line: line ?? port.t('ui.gift.result', String(res.delta)) };
}

/** 一個送禮窗只送一次：連點第二下不結算。onSent 在結算前呼叫（讓呼叫端先收掉畫面） */
export function onceGiftSender(port: LifeGiftPort, generalId: string, onSent: () => void, onResult: (res: LifeGiftResult) => void): (workUid: string) => Promise<void> {
    let sent = false;
    return async (workUid) => {
        if (sent) return;
        sent = true;
        if (port.confirm && !(await port.confirm(generalId, workUid))) { sent = false; return; }
        onSent();
        onResult(await settleLifeGift(port, generalId, workUid));
    };
}
