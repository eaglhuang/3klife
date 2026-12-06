/**
 * AcademySkillPointLedger 單元測試：學識點帳本、技能學費價格表、師承提示折扣與天花板判定。
 * 規格來源：學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列、§5 裁定 1–3、6。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SKILL_POINT_CONFIG,
    createLedger,
    discountedPrice,
    earnPoints,
    hintDiscountPct,
    skillLearnPrice,
    spendPoints,
    withinCeiling,
} from '../assets/scripts/core/systems/nurture/AcademySkillPointLedger';

export function createAcademySkillPointLedgerSuite(): TestSuite {
    const suite = new TestSuite('AcademySkillPointLedger');

    suite.test('開局帳本：餘額與累計獲得皆為起始點數（20），花費為 0', () => {
        const ledger = createLedger();
        assert.equals(20, ledger.balance, '起始餘額');
        assert.equals(20, ledger.earned, '起始累計獲得');
        assert.equals(0, ledger.spent, '起始花費');
    });

    suite.test('入帳會增加餘額與累計獲得，並回傳新物件、不改動原帳本', () => {
        const before = createLedger(10);
        const result = earnPoints(before, 5);
        assert.isTrue(result.ok, '正數入帳應成功');
        assert.equals(15, result.ledger.balance, '入帳後餘額');
        assert.equals(15, result.ledger.earned, '入帳後累計獲得');
        assert.equals(10, before.balance, '原帳本餘額不變');
        assert.isTrue(result.ledger !== before, '應回傳新物件');
    });

    suite.test('扣款不足：回 ok:false、原因為 insufficient，並回傳原物件（餘額不變、不為負）', () => {
        const before = createLedger(20);
        const result = spendPoints(before, 21);
        assert.isFalse(result.ok, '扣款超過餘額應失敗');
        assert.isTrue(!result.ok && result.reason === 'insufficient', '原因應為 insufficient');
        assert.isTrue(result.ledger === before, '失敗時應回傳原物件');
        assert.equals(20, result.ledger.balance, '餘額不變');
    });

    suite.test('扣款恰好扣到 0 成功，之後再扣 1 則失敗且不出現負數', () => {
        const drained = spendPoints(createLedger(20), 20);
        assert.isTrue(drained.ok, '扣到 0 應成功');
        assert.equals(0, drained.ledger.balance, '扣完餘額為 0');
        assert.equals(20, drained.ledger.spent, '累計花費為 20');
        const again = spendPoints(drained.ledger, 1);
        assert.isFalse(again.ok, '餘額 0 再扣應失敗');
        assert.equals(0, again.ledger.balance, '不得出現負數');
    });

    suite.test('非法金額（負數、小數）入帳與扣款皆回 invalid-amount，帳本不變', () => {
        const ledger = createLedger(20);
        const negEarn = earnPoints(ledger, -1);
        const fracSpend = spendPoints(ledger, 1.5);
        assert.isTrue(!negEarn.ok && negEarn.reason === 'invalid-amount', '負數入帳應為 invalid-amount');
        assert.isTrue(!fracSpend.ok && fracSpend.reason === 'invalid-amount', '小數扣款應為 invalid-amount');
        assert.equals(20, negEarn.ledger.balance, '負數入帳後餘額不變');
    });

    suite.test('價格表（small 基礎 15）：Lv1=15、Lv2=24、Lv3=36', () => {
        assert.equals(15, skillLearnPrice('small', 1), 'small Lv1');
        assert.equals(24, skillLearnPrice('small', 2), 'small Lv2');
        assert.equals(36, skillLearnPrice('small', 3), 'small Lv3');
    });

    suite.test('價格表（medium 基礎 30）：Lv1=30、Lv2=48、Lv3=72', () => {
        assert.equals(30, skillLearnPrice('medium', 1), 'medium Lv1');
        assert.equals(48, skillLearnPrice('medium', 2), 'medium Lv2');
        assert.equals(72, skillLearnPrice('medium', 3), 'medium Lv3');
    });

    suite.test('價格表（large 基礎 55）：Lv1=55、Lv2=88、Lv3=132', () => {
        assert.equals(55, skillLearnPrice('large', 1), 'large Lv1');
        assert.equals(88, skillLearnPrice('large', 2), 'large Lv2');
        assert.equals(132, skillLearnPrice('large', 3), 'large Lv3');
    });

    suite.test('技能等級超出 1～3 或檔位不存在時丟錯', () => {
        assert.throws(() => skillLearnPrice('small', 0), 'Lv0 應丟錯');
        assert.throws(() => skillLearnPrice('small', 4), 'Lv4 應丟錯');
        assert.throws(() => skillLearnPrice('large', 1.5), '非整數等級應丟錯');
        assert.throws(() => skillLearnPrice('huge' as unknown as 'small', 1), '未知檔位應丟錯');
    });

    suite.test('提示折扣表（版本 C）：Lv1–5 = 10／20／30／35／40', () => {
        assert.equals(10, hintDiscountPct(1), 'Lv1');
        assert.equals(20, hintDiscountPct(2), 'Lv2');
        assert.equals(30, hintDiscountPct(3), 'Lv3');
        assert.equals(35, hintDiscountPct(4), 'Lv4');
        assert.equals(40, hintDiscountPct(5), 'Lv5');
    });

    suite.test('提示級數超出範圍時 clamp 到 [1,5]', () => {
        assert.equals(10, hintDiscountPct(0), '0 應 clamp 為 Lv1');
        assert.equals(10, hintDiscountPct(-3), '負數應 clamp 為 Lv1');
        assert.equals(40, hintDiscountPct(6), '6 應 clamp 為 Lv5');
        assert.equals(40, hintDiscountPct(99), '99 應 clamp 為 Lv5');
        assert.equals(10, hintDiscountPct(NaN), 'NaN 視為 Lv1');
    });

    suite.test('折扣後學費：15 × 90% = 13.5 四捨五入為 14', () => {
        assert.equals(14, discountedPrice(15, 1), '15 + Lv1');
    });

    suite.test('折扣後學費：Lv5（−40%）與 Lv3（−30%）換算正確', () => {
        assert.equals(9, discountedPrice(15, 5), '15 × 60% = 9');
        assert.equals(70, discountedPrice(100, 3), '100 × 70% = 70');
    });

    suite.test('折扣後學費不低於 1', () => {
        assert.equals(1, discountedPrice(1, 5), '1 × 60% = 0.6 應進位為 1');
        assert.equals(1, discountedPrice(0, 5), '0 元學費折後仍至少為 1');
    });

    suite.test('天花板：總花費剛好等於七成為 true，超過一點為 false（預算 107，上限 74.9）', () => {
        assert.isTrue(withinCeiling(70, 100), '100 的七成（70）應為 true');
        assert.isTrue(withinCeiling(74, 107), '74 ≤ 74.9 應為 true');
        assert.isFalse(withinCeiling(75, 107), '75 > 74.9 應為 false');
        assert.isFalse(withinCeiling(71, 100), '71 > 70 應為 false');
    });

    suite.test('預算草稿配置校核：起始 20＋訓練 29＋期中 16＋季事件 12＋結業 30 = 107（4 季）', () => {
        const cfg = ACADEMY_SKILL_POINT_CONFIG;
        const training = 15 * cfg.pointsPerTraining.STRENGTH + 7 * cfg.pointsPerTraining.INTELLECT;
        const total = cfg.startingPoints + training + 2 * cfg.midtermPoints + 4 * cfg.seasonEventPoints + cfg.graduationBonus;
        assert.equals(107, total, '預算總量應為 107');
        assert.equals(0.7, cfg.ceilingRatio, '天花板比例應為 0.7');
        assert.equals(3, cfg.maxSkillLevel, 'Lv 上限應為 3');
    });

    return suite;
}
