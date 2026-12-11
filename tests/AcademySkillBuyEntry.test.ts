/**
 * AcademySkillBuyEntry.test.ts — 季末買戰法補充資料單元測試：主修折扣、預覽學費、列順序、本季小結。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SEASON_BUY_RULES,
    previewSeasonBuyRows,
    previewSeasonPrice,
    seasonBuySummary,
    seasonMainStatDiscountPct,
} from '../assets/scripts/core/systems/nurture/AcademySkillBuyEntry';
import { applySeasonDiscount, purchaseTactic } from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { buildSeasonEndViewModel } from '../assets/scripts/core/systems/nurture/AcademySeasonEndViewModel';
import {
    createLedger,
    cumulativeLearnPrice,
    discountedPrice,
    earnPoints,
} from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';
import {
    createKnowledgeLedger,
    earnKnowledge,
    purchaseTacticWithKnowledge,
} from '../assets/scripts/core/systems/nurture/AcademyKnowledgeLedger';

export function createAcademySkillBuyEntrySuite(): TestSuite {
    const suite = new TestSuite('AcademySkillBuyEntry');

    suite.test('主修屬性相同才打折，缺值不打折', () => {
        const pct = ACADEMY_SEASON_BUY_RULES.mainStatDiscountPct;
        assert.equals(pct, seasonMainStatDiscountPct('str', 'str'), '同屬性打折');
        assert.equals(0, seasonMainStatDiscountPct('int', 'str'), '不同屬性不打折');
        assert.equals(0, seasonMainStatDiscountPct(null, 'str'), '戰法無屬性不打折');
        assert.equals(0, seasonMainStatDiscountPct('str', null), '無主修不打折');
    });

    suite.test('預覽學費四捨五入、至少 1，0 維持 0', () => {
        assert.equals(40, previewSeasonPrice(50, 20), '50 打 8 折為 40');
        assert.equals(1, previewSeasonPrice(1, 90), '至少 1');
        assert.equals(0, previewSeasonPrice(0, 20), '不可買維持 0');
        assert.equals(50, previewSeasonPrice(50, 0), '無折扣不變');
        assert.throws(() => previewSeasonPrice(-1, 10), '負學費丟錯');
    });

    suite.test('previewSeasonBuyRows 保持列順序，只對主修屬性列打折', () => {
        const ledger = createLedger(100);
        const vm = buildSeasonEndViewModel({
            ledger,
            purchasesThisSeason: 0,
            spentThisSeason: 0,
            candidates: [
                { id: 'T-A', tier: 'small', hintLevel: 0 },
                { id: 'T-B', tier: 'medium', hintLevel: 0 },
            ],
            secretIds: [],
        });
        const stats: Record<string, 'str' | 'int'> = { 'T-A': 'str', 'T-B': 'int' };
        const rows = previewSeasonBuyRows(vm, 'str', (id) => stats[id] ?? null);
        assert.equals('T-A', rows[0].id, '順序第一列');
        assert.equals('T-B', rows[1].id, '順序第二列');
        assert.equals(ACADEMY_SEASON_BUY_RULES.mainStatDiscountPct, rows[0].seasonDiscountPct, '主修列打折');
        assert.equals(0, rows[1].seasonDiscountPct, '非主修列不打折');
        assert.equals(previewSeasonPrice(vm.rows[0].price, rows[0].seasonDiscountPct), rows[0].previewPrice, '預覽價');
    });

    suite.test('本季小結：本季獲得、已花、剩餘不為負', () => {
        let ledger = createLedger(20);
        const seasonStartEarned = ledger.earned;
        ledger = earnPoints(ledger, 12).ledger;
        const s = seasonBuySummary({ ledger, seasonStartEarned, spentThisSeason: 15, seasonCap: 40, learnedCount: 2 });
        assert.equals(12, s.earnedThisSeason, '本季獲得');
        assert.equals(25, s.remainingCap, '剩餘 = 上限 − 已花');
        assert.equals(2, s.learnedCount, '已學戰法數');
        const over = seasonBuySummary({ ledger, seasonStartEarned, spentThisSeason: 99, seasonCap: 40, learnedCount: 0 });
        assert.equals(0, over.remainingCap, '超額時剩餘為 0');
    });

    const BASE_ID = 'T-DISCOUNT';
    const rich = () => createLedger(500);
    const baseMedium = cumulativeLearnPrice('medium', 1, 0);
    const none = { purchasesThisSeason: 0, spentThisSeason: 0 };

    suite.test('舊呼叫（不傳季折扣）價格與舊版一致', () => {
        const r = purchaseTactic(rich(), 'medium', none);
        assert.equals(discountedPrice(baseMedium, 0), r.price, '未提示未折扣');
        const withZero = purchaseTactic(rich(), 'medium', { ...none, seasonDiscountPct: 0 });
        assert.equals(r.price, withZero.price, '季折扣 0 等同舊呼叫');
        const hinted = purchaseTactic(rich(), 'medium', { ...none, hintLevel: 2 });
        assert.equals(discountedPrice(baseMedium, 2), hinted.price, '提示折扣維持原樣');
    });

    suite.test('預覽價＝實扣價（無提示與有提示）', () => {
        const pct = 20;
        const plain = purchaseTactic(rich(), 'medium', { ...none, seasonDiscountPct: pct });
        assert.equals(previewSeasonPrice(baseMedium, pct), plain.price, '無提示：預覽價＝實扣價');
        const hintPrice = discountedPrice(baseMedium, 3);
        const hinted = purchaseTactic(rich(), 'medium', { ...none, hintLevel: 3, seasonDiscountPct: pct });
        assert.equals(previewSeasonPrice(hintPrice, pct), hinted.price, '有提示：預覽價＝實扣價');
    });

    suite.test('實扣後餘額減去實際折扣價', () => {
        const r = purchaseTactic(rich(), 'medium', { ...none, seasonDiscountPct: 30 });
        assert.isTrue(r.ok, '餘額足夠應成功');
        assert.equals(500 - r.price, r.ledger.balance, '餘額 = 起始 − 實扣價');
        assert.equals(r.price, r.ledger.spent, '已花 = 實扣價');
    });

    suite.test('季折扣為負數不加價', () => {
        const r = purchaseTactic(rich(), 'medium', { ...none, seasonDiscountPct: -30 });
        assert.equals(baseMedium, r.price, '負折扣視為 0');
        assert.equals(baseMedium, applySeasonDiscount(baseMedium, -5), '函式層同樣不加價');
    });

    suite.test('季折扣超過 100 視為 100，結果至少 1', () => {
        assert.equals(applySeasonDiscount(baseMedium, 100), applySeasonDiscount(baseMedium, 150), '超過上限視為上限');
        assert.equals(1, applySeasonDiscount(baseMedium, 150), '100% 折扣至少 1 點');
        const r = purchaseTactic(rich(), 'medium', { ...none, seasonDiscountPct: 999 });
        assert.equals(1, r.price, '實扣也至少 1');
    });

    suite.test('季折扣非有限數視為 0', () => {
        assert.equals(baseMedium, applySeasonDiscount(baseMedium, NaN), 'NaN 不打折');
        assert.equals(baseMedium, applySeasonDiscount(baseMedium, Infinity), 'Infinity 不打折');
    });

    suite.test('價格為 0 維持 0，負價或非有限價丟錯', () => {
        assert.equals(0, applySeasonDiscount(0, 50), '0 價維持 0');
        assert.throws(() => applySeasonDiscount(-1, 10), '負價丟錯');
        assert.throws(() => applySeasonDiscount(NaN, 10), 'NaN 價丟錯');
    });

    suite.test('折扣後仍受單季上限判定', () => {
        const r = purchaseTactic(rich(), 'medium', { purchasesThisSeason: 0, spentThisSeason: 1e9, seasonDiscountPct: 50 });
        assert.isFalse(r.ok, '超過單季上限不可買');
        if (!r.ok) assert.equals('season-cap', r.reason, '原因為單季上限');
        assert.equals(500, r.ledger.balance, '失敗時帳本不變');
    });

    suite.test('統一帳本購買：預覽價＝實扣價，明細記入 tactic 用途', () => {
        const earned = earnKnowledge(createKnowledgeLedger(), 'course', 500);
        assert.isTrue(earned.ok, '入帳成功');
        const r = purchaseTacticWithKnowledge(earned.ok ? earned.ledger : createKnowledgeLedger(), BASE_ID, 'medium', {
            ...none,
            seasonDiscountPct: 20,
        });
        assert.isTrue(r.ok, '購買成功');
        assert.equals(previewSeasonPrice(baseMedium, 20), r.price, '統一帳本預覽價＝實扣價');
        assert.equals(500 - r.price, r.ledger.balance, '統一帳本餘額正確');
        const last = r.ledger.entries[r.ledger.entries.length - 1];
        assert.equals('spend', last.kind, '明細為花費');
        assert.equals('tactic', last.category, '用途為 tactic');
        assert.equals(r.price, last.amount, '明細金額為實扣價');
        assert.equals(BASE_ID, last.refId ?? '', '明細關聯戰法');
    });

    suite.test('統一帳本購買舊呼叫（不傳季折扣）維持原價', () => {
        const earned = earnKnowledge(createKnowledgeLedger(), 'course', 500);
        const r = purchaseTacticWithKnowledge(earned.ok ? earned.ledger : createKnowledgeLedger(), BASE_ID, 'medium', none);
        assert.isTrue(r.ok, '購買成功');
        assert.equals(baseMedium, r.price, '未傳折扣等於舊價');
    });

    return suite;
}
