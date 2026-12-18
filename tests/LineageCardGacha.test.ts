/**
 * LineageCardGacha — 傳承卡轉蛋接線：抽券（任務成就給）、扣券抽一次、共用保底表記帳
 */
import { assert, TestSuite } from './TestRunner';
import {
    LINEAGE_CARD_POOL_ID, grantLineageTickets, lineageGachaPityState, lineageTicketCount, spendLineageTicketForPull,
} from '../assets/scripts/core/systems/LineageCardGacha';

export function createLineageCardGachaSuite(): TestSuite {
    const suite = new TestSuite('LineageCardGacha (傳承卡轉蛋接線)');

    suite.test('任務成就給抽券：只增不減；非正整數不變；舊檔缺欄位視為 0', () => {
        assert.equals(0, lineageTicketCount({}));
        assert.equals(3, lineageTicketCount(grantLineageTickets({}, 3)));
        assert.equals(5, lineageTicketCount(grantLineageTickets({ lineageTickets: 2 }, 3)));
        assert.equals(2, lineageTicketCount(grantLineageTickets({ lineageTickets: 2 }, 0)));
        assert.equals(2, lineageTicketCount(grantLineageTickets({ lineageTickets: 2 }, -1)));
    });

    suite.test('抽一次：扣一張券、傳承卡池保底 +1；券不足回 null 且不改存檔', () => {
        const empty = { lineageTickets: 0 };
        assert.equals(null, spendLineageTicketForPull(empty));
        const once = spendLineageTicketForPull({ lineageTickets: 2 });
        assert.isTrue(once !== null);
        assert.equals(1, lineageTicketCount(once!));
        assert.equals(1, lineageGachaPityState(once!).pullCount);
    });

    suite.test('保底記在共用保底表的專屬池，不覆寫其他池', () => {
        const save = { lineageTickets: 1, gachaPity: { 'pool-a': { pullCount: 7 } } };
        const next = spendLineageTicketForPull(save)!;
        const book = next.gachaPity as Record<string, { pullCount: number }>;
        assert.equals(7, book['pool-a'].pullCount, '其他池保持不變');
        assert.equals(1, book[LINEAGE_CARD_POOL_ID].pullCount);
    });

    suite.test('舊存檔沒有共用保底專屬池時，退回 lineageGachaPity；共用表有值就優先用共用表', () => {
        assert.equals(4, lineageGachaPityState({ lineageGachaPity: { pullCount: 4 } }).pullCount);
        const shared = { gachaPity: { [LINEAGE_CARD_POOL_ID]: { pullCount: 9 } }, lineageGachaPity: { pullCount: 4 } };
        assert.equals(9, lineageGachaPityState(shared).pullCount);
    });

    return suite;
}
