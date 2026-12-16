// @spec-source → 主戰場UI規格書.md §4.6 戰場提示／橫幅層級優先序（doc_ui_0001，PROG-2-11093）
/**
 * BattleBannerSlot — 共用橫幅節點（回合橫幅／勝敗橫幅）的單格排隊（純邏輯，不依賴 cc）。
 *
 * 問題：回合橫幅與勝敗橫幅共用同一個節點；原本每次 showTurnBanner 都各自 scheduleOnce，
 * 延後播出的舊計時器可能在新橫幅之後才觸發，把較舊的文字蓋回去（疊字、錯字）。
 *
 * 規則：
 * - 單格上限：同一時間只允許一條待播（pending）；後來的同層橫幅取代前一條，不堆疊。
 * - 勝敗（result）出現：立刻作廢所有待播回合橫幅（勝敗優先序最高）。
 * - 世代 token：每次 offer 換新 token；計時器回來時 token 對不上就直接不播（取代掉的舊計時器不會再出現）。
 * - 過期丟棄：計時器晚於預定時間超過 maxLateMs（例如暫停、分頁切回、x2 補算）就丟掉，不會晚很久才冒出來。
 *
 * 只管「要不要播、什麼時候播」；實際畫面仍由 DeployComposite／TurnBannerComposite 負責。
 * Unity 對照：像 UI 的單一 Toast 槽位加上「取消舊 Coroutine」的 token 檢查。
 */

export type BannerSlotLayer = 'turnBanner' | 'result';

export interface BannerSlotItem<C = unknown> {
    layer: BannerSlotLayer;
    text: string;
    color: C;
    durationSec: number;
}

/**
 * 勝敗優先規則（排隊與全屏延後共用）：待播／暫存的是勝敗橫幅時，後到的回合橫幅不可取代它。
 */
export function isBannerBlockedBy(pendingLayer: BannerSlotLayer | null, incoming: BannerSlotLayer): boolean {
    return pendingLayer === 'result' && incoming === 'turnBanner';
}

export interface BannerSlotPlan {
    /** 這次排程的世代 token；計時器觸發時要帶回來給 take */
    token: number;
    /** 要等多久（毫秒）才播；0 表示立刻播 */
    delayMs: number;
}

export interface BattleBannerSlotOptions {
    /** 計時器晚到超過這個毫秒數就丟棄（預設 1500） */
    maxLateMs?: number;
}

interface Pending<C> {
    token: number;
    item: BannerSlotItem<C>;
    plannedStartMs: number;
}

export class BattleBannerSlot<C = unknown> {
    private readonly maxLateMs: number;
    private pending: Pending<C> | null = null;
    private seq = 0;

    constructor(options: BattleBannerSlotOptions = {}) {
        this.maxLateMs = options.maxLateMs ?? 1500;
    }

    /** 待播中的項目（測試與除錯用） */
    get pendingItem(): BannerSlotItem<C> | null { return this.pending?.item ?? null; }

    /**
     * 登記一條要播的橫幅。會取代目前待播的那條（單格，不堆疊）。
     * 勝敗橫幅會連同待播的回合橫幅一起作廢；但待播的勝敗橫幅不會被後來的回合橫幅取代，回合橫幅直接回傳 null。
     */
    offer(item: BannerSlotItem<C>, nowMs: number, waitMs: number): BannerSlotPlan | null {
        if (isBannerBlockedBy(this.pending?.item.layer ?? null, item.layer)) return null;
        const delayMs = waitMs > 0 ? waitMs : 0;
        this.seq += 1;
        this.pending = { token: this.seq, item, plannedStartMs: nowMs + delayMs };
        return { token: this.seq, delayMs };
    }

    /**
     * 計時器觸發時來取項目。token 不是最新、沒有待播、或晚到超過 maxLateMs 都回傳 null（不播）。
     * 成功取出後單格清空。
     */
    take(token: number, nowMs: number): BannerSlotItem<C> | null {
        const p = this.pending;
        if (!p || p.token !== token) return null;
        this.pending = null;
        if (nowMs - p.plannedStartMs > this.maxLateMs) return null;
        return p.item;
    }

    /** 清掉待播（戰場重開、銷毀時用）；之後舊計時器全部失效 */
    clear(): void {
        this.pending = null;
        this.seq += 1;
    }
}
