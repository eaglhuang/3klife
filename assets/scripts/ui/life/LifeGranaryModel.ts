// @spec-source → 生活經濟循環（食物換糧）；PROG-2-11945
/**
 * LifeGranaryModel — 糧倉面板的純邏輯：每一列最多能換幾件、換了得多少糧草（不依賴 cc）
 */
import type { GrainExchangeLine } from '../../shared/api/ApiCommands';

export interface GranaryRowView {
    goodId: string;
    itemId: string;
    count: number;
    rate: number;
    /** 糧倉剩餘空間內最多可換幾件（不超過持有） */
    maxCount: number;
}

export function buildGranaryRows(lines: readonly GrainExchangeLine[], food: number, cap: number): GranaryRowView[] {
    const room = Math.max(0, cap - food);
    return lines.map((l) => ({
        goodId: l.goodId, itemId: l.itemId, count: l.count, rate: l.rate,
        maxCount: l.rate > 0 ? Math.max(0, Math.min(l.count, Math.floor(room / l.rate))) : 0,
    }));
}

/** 物品名稱鍵：與雜貨鋪收購面板同一組（life.shop_game.item.<itemId>） */
export function granaryItemNameKey(itemId: string): string {
    return `life.shop_game.item.${itemId}`;
}
