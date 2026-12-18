/**
 * LineageCardGacha — 傳承卡轉蛋接線：抽券（任務成就給）、扣券抽一次、共用保底表記帳
 */
import { assert, TestSuite } from './TestRunner';
import {
    LINEAGE_CARD_POOL_ID, grantLineageTickets, lineageGachaPityState, lineageTicketCount, grantLineageTicketOnAchievement, pullLineageCard, spendLineageTicketForPull, ticketsForNewAchievements,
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

export function createLineageCardPullSuite(): TestSuite {
    const suite = new TestSuite('LineageCardGacha 抽卡與成就抽券');
    const pool = [{ cardId: 'card-a', weight: 1 }, { cardId: 'card-b', weight: 3 }];

    suite.test('成就抽券：每個新成就給 1 張（或指定張數）；空陣列為 0', () => {
        assert.equals(0, ticketsForNewAchievements([]));
        assert.equals(2, ticketsForNewAchievements(['a1', 'a2']));
        assert.equals(6, ticketsForNewAchievements(['a1', 'a2'], 3));
        assert.equals(1, ticketsForNewAchievements(['a1'], 0));
    });

    suite.test('空池不能抽：不扣券、不計保底', () => {
        const save = { lineageTickets: 2 };
        const res = pullLineageCard(save, [], () => 0);
        assert.isFalse(res.ok);
        assert.equals('POOL_EMPTY', (res as { reason: string }).reason);
        assert.equals(2, lineageTicketCount(save));
    });

    suite.test('沒券不能抽：回 NO_TICKET，存檔不變', () => {
        const res = pullLineageCard({ lineageTickets: 0 }, pool, () => 0);
        assert.isFalse(res.ok);
        assert.equals('NO_TICKET', (res as { reason: string }).reason);
    });

    suite.test('抽一次：依權重出卡（rng 0 出 card-a；rng 0.5 出 card-b）、扣券、保底 +1', () => {
        const low = pullLineageCard({ lineageTickets: 2 }, pool, () => 0);
        assert.isTrue(low.ok);
        assert.equals('card-a', (low as { cardId: string }).cardId);
        const high = pullLineageCard({ lineageTickets: 2 }, pool, () => 0.5);
        assert.equals('card-b', (high as { cardId: string }).cardId);
        const saved = (high as { save: { lineageTickets: number } }).save;
        assert.equals(1, saved.lineageTickets);
        assert.equals(1, lineageGachaPityState(saved as Parameters<typeof lineageGachaPityState>[0]).pullCount);
    });

    suite.test('權重非正的條目不會被抽到', () => {
        const res = pullLineageCard({ lineageTickets: 1 }, [{ cardId: 'off', weight: 0 }, { cardId: 'on', weight: 1 }], () => 0.99);
        assert.equals('on', (res as { cardId: string }).cardId);
    });

    return suite;
}

export function createLineageCardAchievementEntrySuite(): TestSuite {
    const suite = new TestSuite('LineageCardGacha 成就給券獨立入口');

    suite.test('grantLineageTicketOnAchievement：每個新成就加一張；無新成就回原物件', () => {
        const save = { lineageTickets: 1 };
        assert.equals(3, lineageTicketCount(grantLineageTicketOnAchievement(save, ['a1', 'a2'])));
        assert.isTrue(grantLineageTicketOnAchievement(save, []) === save, '無新成就應回傳同一物件');
    });

    return suite;
}
