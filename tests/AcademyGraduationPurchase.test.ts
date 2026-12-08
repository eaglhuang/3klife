/**
 * AcademyGraduationPurchase 單元測試：結業規劃（tier1 自動學、奧義排除、無檔位暫不提供）與學識點購買
 * （累計計價、提示折扣、單季上限、扣點）。PM 裁定 12/07（暫定，傳承專家代裁）。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_TACTIC_TIER_TABLE,
    planGraduationTactics,
    purchaseTactic,
    type AcademyTacticTierTable,
} from '../assets/scripts/core/systems/nurture/AcademyGraduationPurchase';
import { ACADEMY_SKILL_POINT_CONFIG, createLedger } from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';

export function createAcademyGraduationPurchaseSuite(): TestSuite {
    const suite = new TestSuite('AcademyGraduationPurchase');

    const table: AcademyTacticTierTable = {
        schemaVersion: 1,
        tiers: { A: 'small', B: 'small', C: 'medium', D: 'large', S1: 'small' },
        secretTacticIds: ['X'],
    };

    suite.test('規劃：免費自動學的是第一個未學的 tier1（small），其餘未學者列為可購買', () => {
        const plan = planGraduationTactics(['X', 'A', 'B', 'C', 'D', 'E', 'S1'], new Set(), table);
        assert.equals('A', plan.autoLearned, '第一個 tier1 免費');
        assert.equals('B,C,D,S1', plan.purchasable.map((o) => o.id).join(','), '其餘可購買依來源順序');
        assert.equals(15, plan.purchasable[0].price, 'small 首次 15');
        assert.equals(30, plan.purchasable[1].price, 'medium 首次 30');
        assert.equals(55, plan.purchasable[2].price, 'large 首次 55');
    });

    suite.test('規劃：已學會的戰法不再出現在自動學或可購買', () => {
        const plan = planGraduationTactics(['A', 'B', 'C'], new Set(['A']), table);
        assert.equals('B', plan.autoLearned, 'A 已學，自動學改為 B');
        assert.equals('C', plan.purchasable.map((o) => o.id).join(','), '只剩 C 可購買');
    });

    suite.test('規劃：池中沒有未學的 tier1 時 autoLearned 為 null', () => {
        const plan = planGraduationTactics(['C', 'D'], new Set(), table);
        assert.equals(null, plan.autoLearned, '沒有 tier1 不自動學');
        assert.equals(2, plan.purchasable.length, 'C、D 仍可購買');
    });

    suite.test('規劃：奧義永遠排除（不自動學、不可購買），即使表內標了檔位', () => {
        const plan = planGraduationTactics(['X'], new Set(), table);
        assert.equals(null, plan.autoLearned, '奧義不自動學');
        assert.equals(0, plan.purchasable.length, '奧義不可購買');
        assert.equals('X', plan.excludedSecret.join(','), '列入奧義排除');
    });

    suite.test('規劃：沒有檔位資料的戰法暫不提供，列入 unclassified', () => {
        const plan = planGraduationTactics(['E', 'F'], new Set(), table);
        assert.equals('E,F', plan.unclassified.join(','), '無檔位列入待補');
        assert.equals(0, plan.purchasable.length, '無檔位不可購買');
    });

    suite.test('規劃：重複 id 只算一次', () => {
        const plan = planGraduationTactics(['A', 'A', 'C', 'C'], new Set(), table);
        assert.equals('A', plan.autoLearned, 'A 免費一次');
        assert.equals(1, plan.purchasable.length, 'C 只列一次');
    });

    suite.test('正式表：奧義清單含曹操 ult 戰法，且結業規劃不會把它列為可購買', () => {
        assert.isTrue(ACADEMY_TACTIC_TIER_TABLE.secretTacticIds.indexOf('tactic-tpl-cao-cao-ult-control') >= 0, '奧義清單應含該 id');
        const plan = planGraduationTactics(['tactic-tpl-cao-cao-ult-control'], new Set(), ACADEMY_TACTIC_TIER_TABLE);
        assert.equals(0, plan.purchasable.length, '奧義不可購買');
    });

    suite.test('正式表已補暫定檔位：tactic-cavalry-shock 為 medium，結業可用 30 點購買', () => {
        const plan = planGraduationTactics(['tactic-cavalry-shock'], new Set(['tactic-spear-phalanx']), ACADEMY_TACTIC_TIER_TABLE);
        assert.equals(1, plan.purchasable.length, '已補檔位，可購買');
        assert.equals('medium', plan.purchasable[0].tier, '檔位 medium');
        assert.equals(30, plan.purchasable[0].price, '首次價格 30');
    });

    suite.test('正式表：不在檔位表內的戰法仍列入 unclassified（待 PM 補表）', () => {
        const plan = planGraduationTactics(['tactic-not-in-table'], new Set(), ACADEMY_TACTIC_TIER_TABLE);
        assert.equals('tactic-not-in-table', plan.unclassified.join(','), '表外 id 列入待補');
        assert.equals(0, plan.purchasable.length, '表外 id 不可購買');
    });

    suite.test('購買：扣點成功，帳本餘額與花費同步變動', () => {
        const r = purchaseTactic(createLedger(50), 'medium', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isTrue(r.ok, '餘額 50 買中檔 30 應成功');
        assert.equals(30, r.price, '首次價格 30');
        if (r.ok) {
            assert.equals(20, r.ledger.balance, '餘額 20');
            assert.equals(30, r.ledger.spent, '花費 30');
        }
    });

    suite.test('購買：餘額不足回 insufficient，帳本不變', () => {
        const ledger = createLedger(20);
        const r = purchaseTactic(ledger, 'medium', { purchasesThisSeason: 0, spentThisSeason: 0 });
        assert.isFalse(r.ok, '20 點買 30 應失敗');
        if (!r.ok) {
            assert.equals('insufficient', r.reason, '原因為餘額不足');
            assert.equals(ledger.balance, r.ledger.balance, '帳本不變');
        }
    });

    suite.test('購買：提示折扣依級數（Lv2 = −20%），未提示不給折扣（PM 裁定 12/07）', () => {
        const hinted = purchaseTactic(createLedger(50), 'medium', { purchasesThisSeason: 0, spentThisSeason: 0, hintLevel: 2 });
        assert.equals(24, hinted.price, '30 × 80% = 24');
        const plain = purchaseTactic(createLedger(50), 'medium', { purchasesThisSeason: 0, spentThisSeason: 0, hintLevel: 0 });
        assert.equals(30, plain.price, '未提示原價 30');
    });

    suite.test('購買：累計計價，同季第二次更貴（small 第 2 次 17）', () => {
        const r = purchaseTactic(createLedger(50), 'small', { purchasesThisSeason: 1, spentThisSeason: 15 });
        assert.isTrue(r.ok, '單季花 15、上限 40，第 2 次 17 應可買');
        assert.equals(17, r.price, '第 2 次價格 17');
    });

    suite.test('購買：單季上限擋下，帳本不變（reason season-cap）', () => {
        const ledger = createLedger(500);
        const cap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
        const r = purchaseTactic(ledger, 'small', { purchasesThisSeason: 2, spentThisSeason: cap - 10 });
        assert.isFalse(r.ok, '超過單季上限應失敗');
        if (!r.ok) {
            assert.equals('season-cap', r.reason, '原因為單季上限');
            assert.equals(500, r.ledger.balance, '餘額不被扣');
        }
    });

    suite.test('購買：累計次數為負數丟錯，不靜默扣點', () => {
        assert.throws(() => purchaseTactic(createLedger(50), 'small', { purchasesThisSeason: -1, spentThisSeason: 0 }), '負數次數應丟錯');
    });

    return suite;
}
