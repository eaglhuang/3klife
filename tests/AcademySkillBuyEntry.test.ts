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
import { buildSeasonEndViewModel } from '../assets/scripts/core/systems/nurture/AcademySeasonEndViewModel';
import { createLedger, earnPoints } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';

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

    return suite;
}
