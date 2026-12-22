// @spec-source → 武將生活系統；PROG-2-12617（抓放指派武將去店家）
/**
 * LifeVenueCommand — 玩家直接下指令：指定某位武將去某間店（純邏輯，無 Cocos 依賴）
 *
 * 規則：指令壓過排程、需求、個性；有效到下一時段（切時段的一方呼叫 clear）。
 * 只存記憶體，不進存檔。生活層與市井大街疊層共用同一本（venueCommands）。
 */
export class LifeVenueCommandBook {
    private readonly orders = new Map<string, string>();

    /** 指定去某間店；同一人再下一次指令就蓋掉前一個 */
    public assign(actorId: string, venueId: string): void {
        this.orders.set(actorId, venueId);
    }

    /** 目前受指派的店；沒有指令回 null */
    public venueOf(actorId: string): string | null {
        return this.orders.get(actorId) ?? null;
    }

    /** 進入下一時段：指令全部到期 */
    public clear(): void {
        this.orders.clear();
    }
}

export const venueCommands = new LifeVenueCommandBook();
