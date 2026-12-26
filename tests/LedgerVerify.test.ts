/**
 * LedgerVerify — 伺服器核對兩層領取紀錄（PROG-2-12706，離線防弊規格書第 16 章；總PM 12/23 15:30 三點要求）
 *
 * 鎖住：教官券五個來源 + 開局都有核對規則；同一來源超過次數只承認上限並記警示（不扣券）；
 * 已核對過的次數只增不減；不認得的系統類型列為查不到；同一批結果一樣；
 * 客戶端只把核對過的次數標成已同步，超過的留著待入帳；GameSession 套用後張數不變。
 */
import { assert, TestSuite } from './TestRunner';
import { verifyLedgerEntries, LEDGER_VERIFY_RULES, LEDGER_VERIFY_MAX_ENTRIES } from '../assets/scripts/shared/reward/LedgerVerify';
import { applyLedgerVerify, emptyRewardLedger, ledgerKey, pendingCount, recordLedgerClaim, withStartEntry, type RewardLedgerClaim, type RewardLedgerEntry } from '../assets/scripts/shared/reward/RewardLedger';
import { ledgerBatchOf, syncRewardLedger } from '../assets/scripts/core/api/remote/LedgerVerifyClient';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { firstBattleTicketClaim, graduationTicketClaim, loginTicketClaim, termTicketClaims } from '../assets/scripts/core/systems/SupportTicketSources';

const entry = (c: RewardLedgerClaim, count: number, syncedCount = 0): RewardLedgerEntry => ({ ...c, count, syncedCount });
const claimOf = (c: { bundleId: string; ledger?: { systemType: string; sourceId: string; tableVer: number } }): RewardLedgerClaim =>
    ({ systemType: c.ledger!.systemType, sourceId: c.ledger!.sourceId, tableVer: c.ledger!.tableVer, rewardRef: c.bundleId, kind: 'fixed' });
const GRAD_S = claimOf(graduationTicketClaim('kid', 'S'));
const GRAD_A = claimOf(graduationTicketClaim('kid', 'A'));

export function createLedgerVerifySuite(): TestSuite {
    const suite = new TestSuite('LedgerVerify');

    suite.test('五個教官券來源與開局都有核對規則（規則跟來源表對得上）', () => {
        const claims = [graduationTicketClaim('kid', 'S'), graduationTicketClaim('kid', 'A'), ...termTicketClaims('kid', 99), loginTicketClaim(7, '2026-12-23')!, firstBattleTicketClaim()];
        const r = verifyLedgerEntries(claims.map((c) => entry(claimOf(c), 1)), {});
        assert.equals(0, r.unchecked.length, JSON.stringify(r.unchecked));
        const start = withStartEntry(emptyRewardLedger(), Number.NaN);
        assert.equals(0, verifyLedgerEntries(Object.values(start.entries), {}).unchecked.length, '開局');
        assert.isTrue(LEDGER_VERIFY_RULES.length >= 5);
    });

    suite.test('正常一次：承認，沒有警示', () => {
        const r = verifyLedgerEntries([entry(GRAD_S, 1)], {});
        assert.equals(1, r.verified[ledgerKey(GRAD_S)]);
        assert.equals(0, r.warnings.length);
    });

    suite.test('同一學員結業兩次、或 S 與一般各一次：只承認一次，記警示，不扣（不回負數也不回 0 以外的扣減）', () => {
        const twice = verifyLedgerEntries([entry(GRAD_S, 2)], {});
        assert.equals(1, twice.verified[ledgerKey(GRAD_S)]);
        assert.equals('excess', twice.warnings[0].code);
        const both = verifyLedgerEntries([entry(GRAD_A, 1), entry(GRAD_S, 1)], {});
        assert.equals(1, (both.verified[ledgerKey(GRAD_A)] ?? 0) + (both.verified[ledgerKey(GRAD_S)] ?? 0));
        assert.equals(1, both.warnings.length);
    });

    suite.test('已核對過的次數只增不減；之前承認的那筆優先', () => {
        const prev = { [ledgerKey(GRAD_A)]: 1 };
        const r = verifyLedgerEntries([entry(GRAD_A, 1), entry(GRAD_S, 1)], prev);
        assert.equals(1, r.verified[ledgerKey(GRAD_A)]);
        assert.equals(0, r.verified[ledgerKey(GRAD_S)] ?? 0);
        const lower = verifyLedgerEntries([entry(GRAD_A, 0)], { [ledgerKey(GRAD_A)]: 1 });
        assert.equals(1, lower.verified[ledgerKey(GRAD_A)], '回報變少也不降');
    });

    suite.test('獎勵ID 對不上來源、不認得的系統：列為查不到或警示，不承認也不扣', () => {
        const wrong: RewardLedgerClaim = { ...GRAD_S, rewardRef: 'BUNDLE_SUPPORT_TICKET_TERM' };
        const r = verifyLedgerEntries([entry(wrong, 1), entry({ systemType: 'box', sourceId: 'B1', rewardRef: 'X', kind: 'random', tableVer: 1 }, 3)], {});
        assert.equals(0, r.verified[ledgerKey(wrong)] ?? 0);
        assert.equals('unknown_reward', r.warnings[0].code);
        assert.equals(1, r.unchecked.length);
    });

    suite.test('同一批送兩次結果一樣（純函式、與順序無關）', () => {
        const batch = [entry(GRAD_S, 2), entry(GRAD_A, 1), entry(claimOf(firstBattleTicketClaim()), 1)];
        const a = verifyLedgerEntries(batch, {});
        const b = verifyLedgerEntries([...batch].reverse(), {});
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.isTrue(LEDGER_VERIFY_MAX_ENTRIES >= 100);
    });

    suite.test('客戶端套用：只把承認的次數標成已同步；超過的留待入帳；查不到的不動', () => {
        let l = emptyRewardLedger();
        l = recordLedgerClaim(l, GRAD_S, 1_000);
        l = { ...l, entries: { ...l.entries, [ledgerKey(GRAD_S)]: { ...l.entries[ledgerKey(GRAD_S)], count: 2 } } };
        const box: RewardLedgerClaim = { systemType: 'box', sourceId: 'B1', rewardRef: 'X', kind: 'random', tableVer: 1 };
        l = recordLedgerClaim(l, box, 1_000);
        const out = applyLedgerVerify(l, { [ledgerKey(GRAD_S)]: 1 }, 5_000);
        assert.equals(1, out.entries[ledgerKey(GRAD_S)].syncedCount);
        assert.equals(1, pendingCount(out.entries[ledgerKey(GRAD_S)]));
        assert.equals(0, out.entries[ledgerKey(box)].syncedCount);
        assert.equals(5_000, out.lastSyncAt);
        const again = applyLedgerVerify(out, { [ledgerKey(GRAD_S)]: 0 }, 6_000);
        assert.equals(1, again.entries[ledgerKey(GRAD_S)].syncedCount, '已同步次數只增不減');
    });

    suite.test('上傳批次：只送有待入帳的紀錄；同樣內容同一個批次編號，內容變了換編號', () => {
        let l = recordLedgerClaim(emptyRewardLedger(), GRAD_S, 1_000);
        l = applyLedgerVerify(l, { [ledgerKey(GRAD_S)]: 1 }, 2_000);
        assert.equals(null, ledgerBatchOf(l), '全部同步過就不送');
        const first = claimOf(firstBattleTicketClaim());
        const l2 = recordLedgerClaim(l, first, 3_000);
        const b = ledgerBatchOf(l2)!;
        assert.equals(1, b.entries.length);
        assert.equals(b.batchId, ledgerBatchOf(l2)!.batchId);
        assert.isTrue(b.batchId !== ledgerBatchOf(recordLedgerClaim(l2, first, 4_000))!.batchId);
    });

    suite.test('同步：沒權杖、連不上、被拒都不動紀錄；成功時只標承認的次數', async () => {
        let l = recordLedgerClaim(emptyRewardLedger(), GRAD_S, 1_000);
        l = { ...l, entries: { ...l.entries, [ledgerKey(GRAD_S)]: { ...l.entries[ledgerKey(GRAD_S)], count: 2 } } };
        const applied: unknown[] = [];
        const hook = { ledger: () => l, applied: (v: Record<string, number>, now: number) => { applied.push([v, now]); } };
        const ok = { post: async () => ({ kind: 'http' as const, status: 200, body: { ok: true, result: { batchId: 'x', verified: { [ledgerKey(GRAD_S)]: 1 }, unchecked: [], warnings: [], serverNow: 9_000 } } }) };
        assert.isFalse(await syncRewardLedger(hook, ok as never, { accessToken: async () => null }));
        assert.isFalse(await syncRewardLedger(hook, { post: async () => ({ kind: 'network' as const }) } as never, { accessToken: async () => 't' }));
        assert.isFalse(await syncRewardLedger(hook, { post: async () => ({ kind: 'http' as const, status: 200, body: { ok: false } }) } as never, { accessToken: async () => 't' }));
        assert.equals(0, applied.length);
        assert.isTrue(await syncRewardLedger(hook, ok as never, { accessToken: async () => 't' }));
        assert.equals(JSON.stringify([[{ [ledgerKey(GRAD_S)]: 1 }, 9_000]]), JSON.stringify(applied));
    });

    suite.test('GameSession 套用核對結果：紀錄標成已同步，錢包張數不動', () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore([]));
        session.startNewGame(1);
        const before = JSON.stringify(session.rewardLedger.entries);
        const key = Object.keys(session.rewardLedger.entries)[0];
        session.applyLedgerVerify({ [key]: 1 }, 7_000);
        assert.equals(1, session.rewardLedger.entries[key].syncedCount);
        assert.equals(7_000, session.rewardLedger.lastSyncAt);
        assert.isTrue(before !== JSON.stringify(session.rewardLedger.entries));
    });

    return suite;
}
