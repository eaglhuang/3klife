/**
 * LifeSideGainBook.ts — 副玩法（打工、聽書、煮菜）每季次數的記憶體計數（純邏輯，不依賴 cc）
 *
 * 這些副玩法不走 LifeSkillPracticeQuota（不扣練習次數），但仍要防止一直刷經驗。
 * 計數放在 GameSession 的記憶體裡、不進存檔：離開大街再進來不會歸零；換季、讀檔、開新局時清空。
 * 鍵 = 季別鍵 + 武將 id + 來源；季別不同的計數不會被讀到，換季時整包丟掉。
 * 單位由呼叫端決定（打工用行動點，聽書與煮菜用次數）。
 */

export type SideGainSource = 'workshop' | 'listen' | 'cooking';

export class LifeSideGainBook {
    private season = '';
    private counts: Record<string, number> = {};

    private keyOf(seasonKey: string, generalId: string, source: SideGainSource): string {
        return `${seasonKey}|${generalId}|${source}`;
    }

    /** 本季該武將該來源已用量；換季後讀到的一律為 0 */
    used(seasonKey: string, generalId: string, source: SideGainSource): number {
        if (!generalId) return 0;
        return this.counts[this.keyOf(seasonKey, generalId, source)] ?? 0;
    }

    /** 還能用多少（下限 0） */
    remaining(seasonKey: string, generalId: string, source: SideGainSource, limit: number): number {
        return Math.max(0, Math.floor(limit) - this.used(seasonKey, generalId, source));
    }

    /** 再花 units 會不會超過上限；units 不是正數或武將 id 為空一律不行 */
    canSpend(seasonKey: string, generalId: string, source: SideGainSource, limit: number, units: number): boolean {
        if (!generalId || !(units > 0)) return false;
        return this.used(seasonKey, generalId, source) + units <= Math.floor(limit);
    }

    /** 記一筆用量；非正數或武將 id 為空時不動。季別換了就先清掉舊季的計數 */
    spend(seasonKey: string, generalId: string, source: SideGainSource, units: number): void {
        if (!generalId || !(units > 0)) return;
        if (this.season !== seasonKey) {
            this.season = seasonKey;
            this.counts = {};
        }
        const k = this.keyOf(seasonKey, generalId, source);
        this.counts[k] = (this.counts[k] ?? 0) + units;
    }

    /** 清空（讀檔、開新局） */
    reset(): void {
        this.season = '';
        this.counts = {};
    }
}

/** 還能不能再來一次：已用量未達上限才開放（上限取整數；0 次就是全部關閉） */
export function sideGainOpen(used: number, limit: number): boolean {
    return used < Math.floor(limit);
}
