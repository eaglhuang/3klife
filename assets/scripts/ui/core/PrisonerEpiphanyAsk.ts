// @spec-source → 放走敵將頓悟（LVL-13，PROG-2-1996）改成先問再扣（PROG-2-12450）
import { withSavesHeld } from '../../core/systems/SavesHeld';
/**
 * PrisonerEpiphanyAsk — 放走俘虜後若有頓悟機會，先跳小卡問；按「學」才扣黃金、執行頓悟。純 TS。
 * 金額與條件不變（ReleaseEpiphany）；存檔格式不變。
 */
export interface EpiphanyAskDeps {
    session: { acceptReleaseEpiphany?(supplies: number): Promise<{ suppliesSpent: number } | null> };
    wallet: { gold(): number; spendGold(amount: number): boolean };
    askEpiphany?: (offer: { cost: number; gold: number }) => Promise<boolean>;
    /** 按了「學」卻沒學到（抽到的人沒有戰法收穫）：提示「沒有新領悟，沒有扣錢」，不能沒反應 */
    onEpiphanyNothing?: () => void;
}

/** 有提議且玩家按「學」才扣；回傳是否真的學了 */
export async function settleEpiphanyOffer(deps: EpiphanyAskDeps, offer: { cost: number } | undefined): Promise<boolean> {
    if (!offer || !deps.askEpiphany || !deps.session.acceptReleaseEpiphany) return false;
    const gold = deps.wallet.gold();
    if (!(await deps.askEpiphany({ cost: offer.cost, gold }))) return false;
    // 學到和扣款寫在同一筆（問玩家的那段不壓存檔）
    const learned = await withSavesHeld(deps.session, async () => {
        const result = await deps.session.acceptReleaseEpiphany!(gold);
        if (!result || result.suppliesSpent <= 0) return false;
        deps.wallet.spendGold(result.suppliesSpent);
        return true;
    });
    if (!learned) deps.onEpiphanyNothing?.();
    return learned;
}
