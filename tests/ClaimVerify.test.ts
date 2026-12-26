/**
 * ClaimVerify — 領取驗算骨架（PROG-2-12702）：固定獎勵帳本重算＋種子隨機抽取，客戶端與伺服器共用。
 *
 * 鎖住：同輸入同輸出、權重分佈、沒中、表裡沒有不算、重複只算一次、舊紀錄用當時版本、
 * 合理張數＝起始＋固定＋隨機－已用、玩家報高改成合理值、報低照玩家、大量紀錄（離線很久）、缺紀錄。
 */
import { assert, TestSuite } from './TestRunner';
import {
    pickRandomRow, fixedLedgerTotal, randomLedgerTotal, reasonableCount, verifyReported,
    grantFixed, drawRandom, spentTotal, fixedTableFromRewardConfig,
    type FixedRewardRow, type RandomRewardRow, type ClaimRecord, type ClaimTables,
} from '../assets/scripts/shared/reward/ClaimVerify';

const FIXED: FixedRewardRow[] = [
    { rewardId: 'R_FIRST', itemId: 'TICKET', count: 5 },
    { rewardId: 'R_TERM', itemId: 'TICKET', count: 5 },
    { rewardId: 'R_TERM', itemId: 'GOLD', count: 100 },
    { rewardId: 'R_OTHER', itemId: 'GOLD', count: 7 },
];
const RANDOM: RandomRewardRow[] = [
    { randomId: 'BOX', itemId: 'TICKET', count: 3, weight: 1 },
    { randomId: 'BOX', itemId: 'TICKET', count: 1, weight: 3 },
    { randomId: 'BOX', itemId: null, count: 0, weight: 6 },
];
const TABLES: Record<number, ClaimTables> = {
    1: { fixed: FIXED, random: RANDOM },
    2: { fixed: FIXED.map((r) => (r.rewardId === 'R_TERM' && r.itemId === 'TICKET' ? { ...r, count: 8 } : r)), random: RANDOM },
};
const SEED = 'seed-abc';
const fixedClaim = (rewardId: string, claimIndex: number, tableVer = 1): ClaimRecord => ({ kind: 'fixed', sourceCode: rewardId, claimIndex, tableVer });
const boxClaim = (claimIndex: number, tableVer = 1): ClaimRecord => ({ kind: 'random', sourceCode: 'SRC_BOX', claimIndex, tableVer, randomId: 'BOX' });

export function createClaimVerifySuite(): TestSuite {
    const suite = new TestSuite('ClaimVerify (領取驗算骨架 PROG-2-12702)');

    suite.test('隨機抽取：同輸入同輸出；換第幾次或種子結果會變', () => {
        const a = pickRandomRow(SEED, 'SRC_BOX', 1, 'BOX', RANDOM);
        assert.equals(JSON.stringify(a), JSON.stringify(pickRandomRow(SEED, 'SRC_BOX', 1, 'BOX', RANDOM)));
        const seen = new Set<string>();
        for (let i = 0; i < 30; i++) seen.add(JSON.stringify(pickRandomRow(SEED, 'SRC_BOX', i, 'BOX', RANDOM)));
        assert.isTrue(seen.size > 1, '不同次數要抽到不同列');
    });

    suite.test('權重分佈：機率＝權重÷同隨機ID總和（10000 次誤差 2% 內）', () => {
        const hits = [0, 0, 0];
        for (let i = 0; i < 10000; i++) {
            const row = pickRandomRow(SEED, 'SRC_BOX', i, 'BOX', RANDOM);
            hits[RANDOM.indexOf(row!)] += 1;
        }
        assert.isTrue(Math.abs(hits[0] / 10000 - 0.1) < 0.02, `第一列 ${hits[0]}`);
        assert.isTrue(Math.abs(hits[1] / 10000 - 0.3) < 0.02, `第二列 ${hits[1]}`);
        assert.isTrue(Math.abs(hits[2] / 10000 - 0.6) < 0.02, `沒中 ${hits[2]}`);
    });

    suite.test('隨機ID 不在表裡或權重總和為 0：回 null（不算）', () => {
        assert.equals(null, pickRandomRow(SEED, 'S', 1, 'NOPE', RANDOM));
        assert.equals(null, pickRandomRow(SEED, 'S', 1, 'Z', [{ randomId: 'Z', itemId: 'TICKET', count: 1, weight: 0 }]));
    });

    suite.test('固定獎勵帳本：表裡沒有的不算、重複只算一次、只算指定道具', () => {
        const claims = [fixedClaim('R_FIRST', 1), fixedClaim('R_TERM', 1), fixedClaim('R_TERM', 2), fixedClaim('R_TERM', 2), fixedClaim('R_FAKE', 1)];
        assert.equals(15, fixedLedgerTotal('TICKET', claims, TABLES));
        assert.equals(200, fixedLedgerTotal('GOLD', claims, TABLES));
    });

    suite.test('舊紀錄用當時的表格版本；版本不存在不算', () => {
        const claims = [fixedClaim('R_TERM', 1, 1), fixedClaim('R_TERM', 2, 2), fixedClaim('R_TERM', 3, 9)];
        assert.equals(13, fixedLedgerTotal('TICKET', claims, TABLES));
    });

    suite.test('隨機帳本：與逐筆抽取加總一致；沒中算 0', () => {
        const claims = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => boxClaim(i));
        let expected = 0;
        for (const c of claims) { const r = pickRandomRow(SEED, c.sourceCode, c.claimIndex, 'BOX', RANDOM); if (r && r.itemId === 'TICKET') expected += r.count; }
        assert.equals(expected, randomLedgerTotal('TICKET', SEED, claims, TABLES));
        assert.equals(expected, randomLedgerTotal('TICKET', SEED, [...claims, boxClaim(3)], TABLES), '重複送只算一次');
    });

    suite.test('合理張數＝起始＋固定＋隨機－已用，不會小於 0', () => {
        const claims = [fixedClaim('R_FIRST', 1), ...[1, 2, 3].map((i) => boxClaim(i))];
        const random = randomLedgerTotal('TICKET', SEED, claims, TABLES);
        assert.equals(10 + 5 + random - 2, reasonableCount({ itemId: 'TICKET', start: 10, spent: 2, seed: SEED, claims, tables: TABLES }));
        assert.equals(0, reasonableCount({ itemId: 'TICKET', start: 0, spent: 999, seed: SEED, claims: [], tables: TABLES }));
    });

    suite.test('玩家報的比合理高：改成合理值並標記；比較低或相同：照玩家的', () => {
        const input = { itemId: 'TICKET', start: 10, spent: 0, seed: SEED, claims: [fixedClaim('R_FIRST', 1)], tables: TABLES };
        const high = verifyReported(99, input);
        assert.equals(15, high.count);
        assert.isTrue(high.tampered);
        const low = verifyReported(12, input);
        assert.equals(12, low.count);
        assert.isTrue(!low.tampered);
        assert.isTrue(!verifyReported(15, input).tampered);
    });

    suite.test('缺紀錄（舊存檔沒有領取紀錄）：只剩起始值', () => {
        assert.equals(10, verifyReported(40, { itemId: 'TICKET', start: 10, spent: 0, seed: SEED, claims: [], tables: TABLES }).count);
    });

    suite.test('離線很久：5000 筆紀錄也算得出、且結果穩定', () => {
        const claims = Array.from({ length: 5000 }, (_, i) => (i % 2 ? boxClaim(i) : fixedClaim('R_TERM', i)));
        const a = reasonableCount({ itemId: 'TICKET', start: 10, spent: 0, seed: SEED, claims, tables: TABLES });
        const b = reasonableCount({ itemId: 'TICKET', start: 10, spent: 0, seed: SEED, claims, tables: TABLES });
        assert.equals(a, b);
        assert.isTrue(a >= 10 + 2500 * 5);
    });

    suite.test('發固定獎勵：輸入獎勵ID 輸出道具清單；表裡沒有回空', () => {
        assert.equals(JSON.stringify([{ itemId: 'TICKET', count: 5 }, { itemId: 'GOLD', count: 100 }]), JSON.stringify(grantFixed('R_TERM', FIXED)));
        assert.equals('[]', JSON.stringify(grantFixed('R_NONE', FIXED)));
    });

    suite.test('抽隨機獎勵：抽 n 次＝第 i～i+n-1 次各抽一次，沒中不列；同輸入同輸出', () => {
        const out = drawRandom('BOX', SEED, 'SRC_BOX', 1, 20, RANDOM);
        let expected = 0;
        for (let i = 1; i <= 20; i++) { const r = pickRandomRow(SEED, 'SRC_BOX', i, 'BOX', RANDOM); if (r && r.itemId) expected += r.count; }
        assert.equals(expected, out.reduce((s, x) => s + x.count, 0));
        assert.isTrue(out.every((x) => x.itemId !== null));
        assert.equals(JSON.stringify(out), JSON.stringify(drawRandom('BOX', SEED, 'SRC_BOX', 1, 20, RANDOM)));
    });

    suite.test('消耗紀錄：同一筆重複只扣一次，只算指定道具', () => {
        const spent = spentTotal('TICKET', [
            { consumeKey: 'pull:1', itemId: 'TICKET', count: 1 }, { consumeKey: 'pull:2', itemId: 'TICKET', count: 10 },
            { consumeKey: 'pull:2', itemId: 'TICKET', count: 10 }, { consumeKey: 'buy:1', itemId: 'GOLD', count: 50 },
        ]);
        assert.equals(11, spent);
    });

    suite.test('A 表可由現有 reward-config.json 轉出（固定數量的效果；範圍數量不算固定）', () => {
        const rows = fixedTableFromRewardConfig({ bundles: [
            { id: 'B1', effects: [{ kind: 'currency', id: 'mentorTickets', amount: 5 }, { kind: 'currency', id: 'silver', amount: { min: 1, max: 3 } }] },
            { id: 'B2', effects: [{ kind: 'item', id: 'ITEM_X', qty: 2 }] },
        ] });
        assert.equals(JSON.stringify([
            { rewardId: 'B1', itemId: 'currency:mentorTickets', count: 5 },
            { rewardId: 'B2', itemId: 'item:ITEM_X', count: 2 },
        ]), JSON.stringify(rows));
    });

    return suite;
}
