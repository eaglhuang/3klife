/**
 * PendingTierA — 甲級待入帳（PROG-2-12707，離線防弊規格書第 7、12 章；總PM 12/23 14:35／15:30）
 *
 * 鎖住：開關預設關（關著時待入帳一律 0，試玩版行為不變）；從沒同步過也是 0；
 * 開著時待入帳＝每筆（count−syncedCount）×套件張數；可用＝餘額−待入帳（不低於 0）；
 * 抽卡扣券看可用張數；開關關著時抽卡完全照舊。
 */
import { assert, TestSuite } from './TestRunner';
import { PENDING_TIER_A_ENABLED, pendingTierAAmount, ticketHold } from '../assets/scripts/shared/reward/PendingTierA';
import { applyLedgerVerify, emptyRewardLedger, ledgerKey, recordLedgerClaim, type RewardLedgerClaim } from '../assets/scripts/shared/reward/RewardLedger';
import { fixedTableFromRewardConfig } from '../assets/scripts/shared/reward/ClaimVerify';
import { LocalGachaService } from '../assets/scripts/core/services/LocalGachaService';

const ROWS = fixedTableFromRewardConfig({ bundles: [
    { id: 'BUNDLE_SUPPORT_TICKET_GRAD_S', effects: [{ kind: 'currency', id: 'mentorTickets', amount: 15 }] },
    { id: 'BUNDLE_SUPPORT_TICKET_FIRST_BATTLE', effects: [{ kind: 'currency', id: 'mentorTickets', amount: 5 }] },
] } as never);
const GRAD_S: RewardLedgerClaim = { systemType: 'academy', sourceId: 'graduation:kid', rewardRef: 'BUNDLE_SUPPORT_TICKET_GRAD_S', kind: 'fixed', tableVer: 1 };
const FIRST: RewardLedgerClaim = { systemType: 'battle', sourceId: 'first-battle', rewardRef: 'BUNDLE_SUPPORT_TICKET_FIRST_BATTLE', kind: 'fixed', tableVer: 1 };
const ITEM = 'currency:mentorTickets';

function synced() {
    let l = recordLedgerClaim(emptyRewardLedger(), FIRST, 1_000);
    l = applyLedgerVerify(l, { [ledgerKey(FIRST)]: 1 }, 2_000);
    return recordLedgerClaim(l, GRAD_S, 3_000);
}

export function createPendingTierASuite(): TestSuite {
    const suite = new TestSuite('PendingTierA');

    suite.test('開關預設關；關著時待入帳一律 0', () => {
        assert.isFalse(PENDING_TIER_A_ENABLED);
        assert.equals(0, pendingTierAAmount(synced(), ITEM, ROWS, false));
        assert.equals(0, pendingTierAAmount(synced(), ITEM, ROWS));
    });

    suite.test('從沒同步過（試玩版、還沒首次連線）：開著也是 0', () => {
        assert.equals(0, pendingTierAAmount(recordLedgerClaim(emptyRewardLedger(), GRAD_S, 1), ITEM, ROWS, true));
    });

    suite.test('開著且同步過：待入帳＝沒核對的次數×張數；已核對的不算', () => {
        assert.equals(15, pendingTierAAmount(synced(), ITEM, ROWS, true));
        assert.equals(0, pendingTierAAmount(synced(), 'currency:gems', ROWS, true));
    });

    suite.test('可用＝餘額−待入帳，不低於 0', () => {
        assert.equals(JSON.stringify({ balance: 20, pending: 15, available: 5 }), JSON.stringify(ticketHold(20, 15)));
        assert.equals(0, ticketHold(10, 15).available);
    });

    suite.test('抽卡：扣券看可用張數；沒有扣留時照舊', async () => {
        const wallet = { gems: 0, gold: 0, tickets: 0, bronze: 0, oracle: 0, mentorTickets: 10, scorePoints: 0 };
        const store = { readPity: () => ({}), writePity: () => undefined, readWallet: () => wallet, writeWallet: () => undefined };
        const general = [{ id: 'g1', name: 'g', rarity: 'SR' } as never];
        const held = new LocalGachaService({ ...store, held: (k: string) => (k === 'mentorTickets' ? 8 : 0) } as never, () => 0.5);
        let refused = false;
        try { await held.performSupportCardSummon('support', 5, general); } catch { refused = true; }
        assert.isTrue(refused, '10 張扣留 8 張，抽 5 張要擋');
        const free = new LocalGachaService(store as never, () => 0.5);
        let ok = true;
        try { await free.performSupportCardSummon('support', 5, general); } catch { ok = false; }
        assert.isTrue(ok, '沒有扣留照舊能抽');
    });

    return suite;
}
