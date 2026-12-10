/**
 * AcademyLedgerWire13b.test.ts — 季末買戰法與結業購買接上學識點單一帳本（ledger13b）：
 * 扣點與餘額檢查走 spendKnowledge／readKnowledgeLedger，季折扣走 applySeasonDiscount，預覽價＝實扣價。
 */
import { assert, TestSuite } from './TestRunner';
import {
    applySeasonDiscount,
    purchaseTacticFromKnowledge,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import {
    ACADEMY_SEASON_BUY_RULES,
    buySeasonTacticFromSnapshot,
    previewSeasonBuyFromSnapshot,
    seasonBuySummary,
} from '../assets/scripts/core/systems/nurture/AcademySkillBuyEntry';
import {
    cumulativeLearnPrice,
    discountedPrice,
    ACADEMY_SKILL_POINT_CONFIG,
} from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import {
    createKnowledgeLedger,
    earnKnowledge,
    readSnapshotKnowledgeLedger,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';

function ledgerWith(points: number) {
    const r = earnKnowledge(createKnowledgeLedger(), 'course', points);
    if (!r.ok) throw new Error('earn failed');
    return r.ledger;
}

export function createAcademyLedgerWire13bSuite(): TestSuite {
    const suite = new TestSuite('AcademyLedgerWire13b (買戰法接單一帳本)');
    const pct = ACADEMY_SEASON_BUY_RULES.mainStatDiscountPct;

    suite.test('結業購買：扣點走 spend 明細（tactic、refId），價格含季折扣', () => {
        const base = cumulativeLearnPrice('medium', 1, 0);
        const price = applySeasonDiscount(base, pct);
        const r = purchaseTacticFromKnowledge(ledgerWith(100), 'T-A', 'medium', {
            purchasesThisSeason: 0, spentThisSeason: 0, seasonDiscountPct: pct, turn: 12,
        });
        assert.isTrue(r.ok);
        if (!r.ok) return;
        assert.equals(price, r.price);
        assert.equals(100 - price, r.ledger.balance);
        const last = r.ledger.entries[r.ledger.entries.length - 1];
        assert.equals('spend', last.kind);
        assert.equals('tactic', last.category);
        assert.equals('T-A', last.refId);
        assert.equals(12, last.turn);
    });

    suite.test('結業購買：餘額不足與單季上限時帳本原物件不變', () => {
        const poor = ledgerWith(1);
        const r1 = purchaseTacticFromKnowledge(poor, 'T', 'medium', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(!r1.ok && r1.reason === 'insufficient');
        assert.isTrue(r1.ledger === poor, '帳本不變');
        const rich = ledgerWith(500);
        const cap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
        const r2 = purchaseTacticFromKnowledge(rich, 'T', 'small', { purchasesThisSeason: 0, spentThisSeason: cap });
        assert.isTrue(!r2.ok && r2.reason === 'season-cap');
        assert.isTrue(r2.ledger === rich);
    });

    suite.test('季末預覽：價格已含主修折扣，預覽價＝實扣價', () => {
        const snapshot = { knowledgeLedger: ledgerWith(200), academyPointsMigrated: true };
        const statOf = (id: string) => (id === 'M' ? 'int' as const : 'str' as const);
        const rows = previewSeasonBuyFromSnapshot(snapshot, 'int', statOf, {
            purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
            candidates: [{ id: 'M', tier: 'medium', hintLevel: 0 }, { id: 'N', tier: 'medium', hintLevel: 2 }],
        });
        assert.equals(pct, rows[0].seasonDiscountPct);
        assert.equals(0, rows[1].seasonDiscountPct);
        for (const row of rows) {
            const bought = buySeasonTacticFromSnapshot(snapshot, row, 'int', statOf, { purchasesThisSeason: 0, spentThisSeason: 0 });
            assert.isTrue(bought.ok);
            if (!bought.ok) return;
            assert.equals(row.price, bought.price, `${row.id} 預覽價＝實扣價`);
            assert.equals(row.price, row.previewPrice);
            assert.equals(200 - bought.price, bought.knowledgeLedger.balance);
        }
        const base = discountedPrice(cumulativeLearnPrice('medium', 1, 0), 0);
        assert.equals(applySeasonDiscount(base, pct), rows[0].price);
    });

    suite.test('可買判斷用折扣後價：餘額剛好夠折扣價、不夠原價仍可買', () => {
        const base = cumulativeLearnPrice('medium', 1, 0);
        const price = applySeasonDiscount(base, pct);
        assert.isTrue(price < base);
        const snapshot = { knowledgeLedger: ledgerWith(price), academyPointsMigrated: true };
        const rows = previewSeasonBuyFromSnapshot(snapshot, 'int', () => 'int', {
            purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
            candidates: [{ id: 'M', tier: 'medium', hintLevel: 0 }],
        });
        assert.isTrue(rows[0].affordable);
        const bought = buySeasonTacticFromSnapshot(snapshot, rows[0], 'int', () => 'int', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(bought.ok);
        if (bought.ok) assert.equals(0, bought.knowledgeLedger.balance);
    });

    suite.test('單一來源：已遷移存檔以 knowledgeLedger 為準，舊 academyPoints 不影響餘額；未遷移舊檔讀舊點數', () => {
        const migrated = { knowledgeLedger: ledgerWith(5), academyPoints: { balance: 999, earned: 999, spent: 0 }, academyPointsMigrated: true };
        const rows = previewSeasonBuyFromSnapshot(migrated, null, () => null, {
            purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
            candidates: [{ id: 'L', tier: 'medium', hintLevel: 0 }],
        });
        assert.isTrue(!rows[0].affordable && rows[0].blockedReason === 'insufficient');
        const legacy = { academyPoints: { balance: 80, earned: 80, spent: 0 } };
        assert.equals(80, readSnapshotKnowledgeLedger(legacy).balance);
        const bought = buySeasonTacticFromSnapshot(legacy, { id: 'L', tier: 'small', hintLevel: 0 }, null, () => null, { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(bought.ok);
        if (bought.ok) {
            assert.equals(80 - bought.price, bought.knowledgeLedger.balance);
            assert.equals(true, bought.academyPointsMigrated);
        }
    });

    suite.test('買不起時不改帳：回傳原因，帳本與快照欄位不動', () => {
        const ledger = ledgerWith(1);
        const snapshot = { knowledgeLedger: ledger, academyPointsMigrated: true };
        const r = buySeasonTacticFromSnapshot(snapshot, { id: 'L', tier: 'medium', hintLevel: 0 }, null, () => null, { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(!r.ok && r.reason === 'insufficient');
        assert.equals(1, r.knowledgeLedger.balance);
        assert.equals(0, r.knowledgeLedger.spent);
        assert.equals(ledger.entries.length, r.knowledgeLedger.entries.length);
    });

    suite.test('本季小結可直接吃統一帳本', () => {
        const s = seasonBuySummary({ ledger: ledgerWith(30), seasonStartEarned: 10, spentThisSeason: 5, seasonCap: 60, learnedCount: 1 });
        assert.equals(20, s.earnedThisSeason);
        assert.equals(30, s.balance);
    });

    return suite;
}
