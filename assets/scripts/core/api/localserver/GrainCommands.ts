// @spec-source → 開局出身選擇規格書（doc_spec_1351）ORG-1 開局小禮物；共用框架總綱 (doc_spec_1182) §5.3 命令路由、§5.5 權威原則
/**
 * GrainCommands — 糧草入帳命令（grain.grant）在本機 adapter 的處理器。
 *
 * 糧草就是府庫軍糧（GameSession 的 military.food），有上限 foodCap。入帳量夾在上限內，
 * 超出的部分記在 lost、不折金（規格未定，先不發明折算）。玩法程式只送「入多少、為什麼」。
 * 純邏輯，不 import cc；實際寫入由宿主（GameSession.creditMilitaryFood）完成。
 */
import type { GrainGrantResult } from '../../../shared/api/ApiCommands';
import { ApiError } from '../../../shared/api/ApiErrors';
import type { LocalApiAdapter } from './LocalApiAdapter';

/** 糧草權威 port：單機由 GameSession 實作；連線時由伺服器取代 */
export interface GrainHost {
    creditMilitaryFood(amount: number): { applied: number; value: number };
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
}
