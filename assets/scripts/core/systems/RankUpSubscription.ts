// @spec-source → PROG-2-1898（名聲達門檻升將階）；勝利結算升將階提示
/**
 * RankUpSubscription — 單場升將階提示的收集（純邏輯，不依賴 cc）。
 * 流程：start() 開始收 → feed(payload) 每收到一筆 GeneralRankPromoted 就呼叫 → text() 取本場將階名 → stop() 結束並清空。
 * 只收玩家本場出陣的武將（playerGeneralIds）；stop 之後 feed 不再收，也不殘留。
 * battleId 只作識別，目前不參與過濾（GeneralRankPromoted 的 payload 沒有場次 id）。
 */
import { generalRankTitle, isPlayerRankUp } from './GeneralRankProgress';

export class RankUpSubscription {
    private active = false;
    private promotions: Array<{ generalId: string; rank: number }> = [];

    constructor(
        private readonly playerGeneralIds: readonly string[],
        readonly battleId: string,
    ) {}

    start(): void {
        this.active = true;
        this.promotions = [];
    }

    feed(payload: { generalId: string; rank: number }): void {
        if (!this.active || !isPlayerRankUp(payload, this.playerGeneralIds)) return;
        this.promotions.push({ generalId: payload.generalId, rank: payload.rank });
    }

    /** 本場最高一階的將階名稱；沒有升階回 undefined */
    text(t?: (key: string) => string): string | undefined {
        if (this.promotions.length === 0) return undefined;
        return generalRankTitle(Math.max(...this.promotions.map((p) => p.rank)), t);
    }

    stop(): void {
        this.active = false;
        this.promotions = [];
    }
}
