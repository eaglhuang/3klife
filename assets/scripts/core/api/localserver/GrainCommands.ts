// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1 開局小禮物；共用框架總綱 (doc_spec_1182) §5.3 命令路由、§5.5 權威原則
/**
 * GrainCommands — 糧草入帳命令（grain.grant）在本機 adapter 的處理器。
 *
 * 糧草就是府庫軍糧（GameSession 的 military.food），有上限 foodCap。入帳量夾在上限內，
 * 超出的部分記在 lost、不折金（規格未定，先不發明折算）。玩法程式只送「入多少、為什麼」。
 * 純邏輯，不 import cc；實際寫入由宿主（GameSession.creditMilitaryFood）完成。
 */
import type { GrainExchangeLine, GrainExchangeQueryResult, GrainExchangeResult, GrainGrantResult } from '../../../shared/api/ApiCommands';
import { DEFAULT_LIFE_GOODS, DEFAULT_PRODUCT_STOCK_CONFIG, productItemIdOf } from '../../economy/LifeProductStock';
import { convertFoodToGrain, resolveFoodGrainRate } from '../../economy/EconomyWalletModel';
import { ApiError } from '../../../shared/api/ApiErrors';
import type { LocalApiAdapter } from './LocalApiAdapter';

/** 糧草權威 port：單機由 GameSession 實作；連線時由伺服器取代 */
export interface GrainHost {
    creditMilitaryFood(amount: number): { applied: number; value: number };
    /** 府庫糧草現況與上限（糧倉兌換用）；沒實作就無法兌換 */
    foodState?(): { food: number; cap: number };
    /** 品目沒有 grainValue 時的退回兌換率（economy-wallet 的 foodToGrainRatePerUnit） */
    foodFallbackRate?(): number;
}

export function registerGrainCommands(adapter: LocalApiAdapter, getHost: () => GrainHost | null): void {
    adapter.register('grain.grant', (args) => {
        const amount = args.amount;
        if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) throw new ApiError('INVALID_SCHEMA', 'amount 必須是正整數');
        if (typeof args.reason !== 'string' || args.reason.length === 0) throw new ApiError('INVALID_SCHEMA', 'reason 不可為空');
        const host = getHost();
        if (!host) throw new ApiError('MAINTENANCE', '糧草宿主尚未綁定');
        const { applied, value } = host.creditMilitaryFood(amount);
        const result: GrainGrantResult = { granted: applied, lost: amount - applied, value };
        return {
            result,
            delta: [{ path: '/military/food', op: 'replace', value }],
            events: [{ evt: 'inventory.changed', data: { currency: 'grain', granted: applied, lost: result.lost, value, reason: args.reason } }],
        };
    });

    // ───────── 糧倉：食物成品兌換糧草（docs 生活經濟落差表 食物換糧） ─────────
    const requireExchangeHost = (): Required<Pick<GrainHost, 'foodState' | 'foodFallbackRate'>> & GrainHost => {
        const host = getHost();
        if (!host || !host.foodState || !host.foodFallbackRate) throw new ApiError('MAINTENANCE', '糧草宿主尚未綁定');
        return host as Required<Pick<GrainHost, 'foodState' | 'foodFallbackRate'>> & GrainHost;
    };

    adapter.register('grain.exchange.query', async () => {
        const host = requireExchangeHost();
        const lines: GrainExchangeLine[] = [];
        for (const good of Array.from(DEFAULT_LIFE_GOODS.values())) {
            if (!good.defaultFoodMode) continue;
            const itemId = productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG);
            const counted = await adapter.invoke('item.count', { itemId });
            const count = (counted.result as { count: number }).count;
            if (count <= 0) continue;
            lines.push({ goodId: good.id, itemId, count, rate: resolveFoodGrainRate(good.grainValue, host.foodFallbackRate()) });
        }
        const { food, cap } = host.foodState();
        const result: GrainExchangeQueryResult = { lines, food, cap };
        return { result };
    });

    adapter.register('grain.exchange', async (args) => {
        const host = requireExchangeHost();
        const count = args.count;
        if (typeof count !== 'number' || !Number.isInteger(count) || count <= 0) throw new ApiError('INVALID_SCHEMA', 'count 必須是正整數');
        const good = typeof args.goodId === 'string' ? DEFAULT_LIFE_GOODS.get(args.goodId) : undefined;
        if (!good || !good.defaultFoodMode) throw new ApiError('INVALID_SCHEMA', 'goodId 不是可兌換的食物成品');
        const itemId = productItemIdOf(good.id, DEFAULT_PRODUCT_STOCK_CONFIG);
        const rate = resolveFoodGrainRate(good.grainValue, host.foodFallbackRate());
        const { food, cap } = host.foodState();
        // 糧倉放不下的部分不扣成品（不讓玩家白白損失）：件數受剩餘空間限制
        if (count * rate > cap - food) throw new ApiError('INVALID_SCHEMA', '糧倉空間不足，無法全部兌換');
        const conv = convertFoodToGrain({ eventId: `grain-exchange:${good.id}`, product: { kind: 'food', itemId }, count, rate, timestamp: Date.now() });
        if (!('batch' in conv)) throw new ApiError('INVALID_SCHEMA', `兌換被拒：${conv.reason}`);
        const consumed = await adapter.invoke('item.consume', { itemId, qty: count, sink: 'GRAIN_EXCHANGE' });
        const credited = host.creditMilitaryFood(conv.grainGained);
        const result: GrainExchangeResult = { goodId: good.id, exchanged: count, grainGained: credited.applied, value: credited.value };
        return {
            result,
            delta: [...(consumed.delta ?? []), { path: '/military/food', op: 'replace', value: credited.value }],
            events: [{ evt: 'inventory.changed', data: { currency: 'grain', granted: credited.applied, value: credited.value, reason: `exchange:${itemId}x${count}` } }],
        };
    });
}
