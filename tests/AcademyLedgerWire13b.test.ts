/**
 * AcademyLedgerWire13b.test.ts — 季末買戰法與結業購買接上學識點單一帳本（ledger13b）：
 * 扣點與餘額檢查走 spendKnowledge／readKnowledgeLedger，季折扣走 applySeasonDiscount，預覽價＝實扣價。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_TACTIC_TIER_TABLE,
    applySeasonDiscount,
    purchaseTacticFromKnowledge,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { seasonDiscountPctOf } from '../assets/scripts/core/systems/nurture/AcademyFacilityBonus';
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
        const snapshot = { knowledgeLedger: ledgerWith(200), academyPointsMigrated: true, facilityLevel: 5 };
        const statOf = (id: string) => (id === 'M' ? 'int' as const : 'str' as const);
        const pct = seasonDiscountPctOf(5);
        const rows = previewSeasonBuyFromSnapshot(snapshot, 'int', statOf, {
            purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
            candidates: [{ id: 'M', tier: 'medium', hintLevel: 0 }, { id: 'N', tier: 'medium', hintLevel: 2 }],
        });
        assert.equals(pct, rows[0].seasonDiscountPct);
        assert.equals(pct, rows[1].seasonDiscountPct, '季折扣依學堂等級，與戰法屬性無關');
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
        const pct = seasonDiscountPctOf(5);
        const price = applySeasonDiscount(base, pct);
        assert.isTrue(price < base);
        const snapshot = { knowledgeLedger: ledgerWith(price), academyPointsMigrated: true, facilityLevel: 5 };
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

    suite.test('買戰法守門：奧義不可用學識點買，點數與帳本都不動', () => {
        const secretId = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
        const ledger = ledgerWith(2000);
        const r = purchaseTacticFromKnowledge(ledger, secretId, 'large', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(!r.ok && r.reason === 'secret', '奧義回傳 secret');
        assert.isTrue(r.ledger === ledger, '帳本原物件不變');
        assert.equals(0, r.price);
        const snapshot = { knowledgeLedger: ledger, academyPointsMigrated: true };
        const b = buySeasonTacticFromSnapshot(snapshot, { id: secretId, tier: 'large', hintLevel: 0 }, null, () => null, { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(!b.ok && b.reason === 'secret', '快照購買同樣擋奧義');
        assert.equals(2000, b.knowledgeLedger.balance);
    });

    suite.test('買戰法守門：已學會的不可重買，回傳 learned 且不扣點', () => {
        const ledger = ledgerWith(500);
        const r = purchaseTacticFromKnowledge(ledger, 'T-HAVE', 'small', {
            purchasesThisSeason: 0, spentThisSeason: 0, learnedIds: new Set(['T-HAVE']),
        });
        assert.isTrue(!r.ok && r.reason === 'learned', '已學會回傳 learned');
        assert.isTrue(r.ledger === ledger, '帳本原物件不變');
        const r2 = purchaseTacticFromKnowledge(ledger, 'T-HAVE', 'small', {
            purchasesThisSeason: 0, spentThisSeason: 0, learnedIds: ['T-HAVE'],
        });
        assert.isTrue(!r2.ok && r2.reason === 'learned', '陣列形式同樣擋');
        const snapshot = { knowledgeLedger: ledger, academyPointsMigrated: true, learnedTactics: ['T-HAVE'] };
        const b = buySeasonTacticFromSnapshot(snapshot, { id: 'T-HAVE', tier: 'small', hintLevel: 0 }, null, () => null, { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(!b.ok && b.reason === 'learned', '快照的 learnedTactics 也要擋');
        assert.equals(500, b.knowledgeLedger.balance);
    });

    suite.test('季末預覽標不可買：奧義與已學會列為不可買、價格 0，即使呼叫端漏傳名單', () => {
        const secretId = ACADEMY_TACTIC_TIER_TABLE.secretTacticIds[0];
        const snapshot = { knowledgeLedger: ledgerWith(2000), academyPointsMigrated: true, learnedTactics: ['L-OWNED'] };
        const rows = previewSeasonBuyFromSnapshot(snapshot, null, () => null, {
            purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
            candidates: [
                { id: secretId, tier: 'large', hintLevel: 0 },
                { id: 'L-OWNED', tier: 'small', hintLevel: 0 },
                { id: 'L-FREE', tier: 'small', hintLevel: 0 },
            ],
        });
        assert.isTrue(!rows[0].affordable && rows[0].blockedReason === 'secret', '奧義預覽標 secret');
        assert.equals(0, rows[0].price);
        assert.isTrue(!rows[1].affordable && rows[1].blockedReason === 'learned', '已學會預覽標 learned');
        assert.equals(0, rows[1].price);
        assert.isTrue(rows[2].affordable && rows[2].blockedReason === 'none', '其他戰法照常可買');
    });

    [1, 3, 5].forEach((level) => {
        suite.test(`學堂 ${level} 級：季末預覽折扣與實扣一致，皆來自 seasonDiscountPctOf`, () => {
            const facilityPct = seasonDiscountPctOf(level);
            const snapshot = { knowledgeLedger: ledgerWith(2000), academyPointsMigrated: true, facilityLevel: level };
            const rows = previewSeasonBuyFromSnapshot(snapshot, 'int', () => 'int', {
                purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
                candidates: [{ id: 'F', tier: 'medium', hintLevel: 0 }],
            });
            const base = cumulativeLearnPrice('medium', 1, 0);
            assert.equals(facilityPct, rows[0].seasonDiscountPct, `${level} 級預覽折扣`);
            assert.equals(applySeasonDiscount(base, facilityPct), rows[0].price, `${level} 級預覽價`);
            const bought = buySeasonTacticFromSnapshot(snapshot, rows[0], 'int', () => 'int', { purchasesThisSeason: 0, spentThisSeason: 0 });
            assert.isTrue(bought.ok);
            if (!bought.ok) return;
            assert.equals(rows[0].price, bought.price, `${level} 級預覽價＝實扣價`);
            assert.equals(2000 - bought.price, bought.knowledgeLedger.balance);
        });
    });

    suite.test('學堂等級缺欄視為 0 級：無季折扣', () => {
        const snapshot = { knowledgeLedger: ledgerWith(2000), academyPointsMigrated: true };
        const rows = previewSeasonBuyFromSnapshot(snapshot, 'int', () => 'int', {
            purchasesThisSeason: 0, spentThisSeason: 0, secretIds: [],
            candidates: [{ id: 'F', tier: 'medium', hintLevel: 0 }],
        });
        assert.equals(0, rows[0].seasonDiscountPct);
        assert.equals(cumulativeLearnPrice('medium', 1, 0), rows[0].price);
    });

    return suite;
}
