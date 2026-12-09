/**
 * AcademySkillPointLedger 單元測試：學識點帳本、技能學費價格表、師承提示折扣與天花板判定。
 * 規格來源：學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列、§5 裁定 1–3、6。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_SKILL_POINT_CONFIG,
    AcademySkillPointLedger,
    AcademySkillPointResult,
    createLedger,
    cumulativeLearnPrice,
    discountedPrice,
    earnPoints,
    hintDiscountPct,
    readAcademyPoints,
    skillLearnPrice,
    spendPoints,
    withinCeiling,
    withinSeasonCap,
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

    suite.test('提示級數超過 5 時 clamp 到 Lv5；未提示（0、負數、NaN）不給折扣（PM 裁定 12/07）', () => {
        assert.equals(0, hintDiscountPct(0), '0 次未提示應為 0%');
        assert.equals(0, hintDiscountPct(-3), '負數應為 0%');
        assert.equals(40, hintDiscountPct(6), '6 應 clamp 為 Lv5');
        assert.equals(40, hintDiscountPct(99), '99 應 clamp 為 Lv5');
        assert.equals(0, hintDiscountPct(NaN), 'NaN 應為 0%');
    });

    suite.test('未提示技能不給折扣：discountedPrice(學費, 0) 等於原價（PM 裁定 12/07 第 5 點）', () => {
        assert.equals(15, discountedPrice(15, 0), '小技能未提示原價 15');
        assert.equals(55, discountedPrice(55, 0), '大技能未提示原價 55');
        assert.equals(9, discountedPrice(10, 1), 'Lv1 提示仍打 9 折');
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
        const total = cfg.startingPoints + training + cfg.midtermPoints + cfg.comingOfAgePoints + 4 * cfg.seasonEventPoints + cfg.graduationBonus;
        assert.equals(107, total, '預算總量應為 107');
        assert.equals(0.7, cfg.ceilingRatio, '天花板比例應為 0.7');
        assert.equals(3, cfg.maxSkillLevel, 'Lv 上限應為 3');
    });

    suite.test('入帳 0 點合法：餘額、累計獲得皆不變，仍回 ok:true', () => {
        const result = earnPoints(createLedger(20), 0);
        assert.isTrue(result.ok, '入帳 0 應成功');
        assert.equals(20, result.ledger.balance, '餘額不變');
        assert.equals(20, result.ledger.earned, '累計獲得不變');
    });

    suite.test('入帳 NaN／Infinity 皆回 invalid-amount，回傳原物件', () => {
        const before = createLedger(20);
        const nanEarn = earnPoints(before, NaN);
        const infEarn = earnPoints(before, Infinity);
        assert.isTrue(!nanEarn.ok && nanEarn.reason === 'invalid-amount', 'NaN 入帳應為 invalid-amount');
        assert.isTrue(!infEarn.ok && infEarn.reason === 'invalid-amount', 'Infinity 入帳應為 invalid-amount');
        assert.isTrue(nanEarn.ledger === before, '失敗時應回傳原物件');
    });

    suite.test('扣款 0 點合法：餘額與花費皆不變，仍回 ok:true', () => {
        const result = spendPoints(createLedger(20), 0);
        assert.isTrue(result.ok, '扣款 0 應成功');
        assert.equals(20, result.ledger.balance, '餘額不變');
        assert.equals(0, result.ledger.spent, '花費仍為 0');
    });

    suite.test('扣款 NaN 回 invalid-amount，回傳原物件', () => {
        const before = createLedger(20);
        const result = spendPoints(before, NaN);
        assert.isTrue(!result.ok && result.reason === 'invalid-amount', 'NaN 扣款應為 invalid-amount');
        assert.isTrue(result.ledger === before, '失敗時應回傳原物件');
    });

    suite.test('開局點數：0 合法；負數、小數、NaN 丟錯', () => {
        assert.equals(0, createLedger(0).balance, '開局 0 點合法');
        assert.throws(() => createLedger(-1), '負數開局應丟錯');
        assert.throws(() => createLedger(1.5), '小數開局應丟錯');
        assert.throws(() => createLedger(NaN), 'NaN 開局應丟錯');
    });

    suite.test('帳本恆等式：連續入帳、扣款、0 點操作後 balance = earned − spent', () => {
        const unwrap = (r: AcademySkillPointResult): AcademySkillPointLedger => {
            if (!r.ok) throw new Error(`預期成功，卻得到 ${r.reason}`);
            return r.ledger;
        };
        let ledger = createLedger(20);
        ledger = unwrap(earnPoints(ledger, 5));
        ledger = unwrap(spendPoints(ledger, 12));
        ledger = unwrap(earnPoints(ledger, 0));
        assert.equals(13, ledger.balance, '餘額應為 13');
        assert.equals(25, ledger.earned, '累計獲得應為 25');
        assert.equals(12, ledger.spent, '累計花費應為 12');
        assert.equals(ledger.earned - ledger.spent, ledger.balance, 'balance 應等於 earned − spent');
    });

    suite.test('技能等級 NaN 丟錯；整數值 2.0 視為 Lv2', () => {
        assert.throws(() => skillLearnPrice('small', NaN), 'NaN 等級應丟錯');
        assert.equals(24, skillLearnPrice('small', 2.0), '2.0 等同 Lv2');
    });

    suite.test('提示級數小數四捨五入後 clamp：2.4→Lv2(20%)、2.6→Lv3(30%)、4.5→Lv5(40%)', () => {
        assert.equals(20, hintDiscountPct(2.4), '2.4 → Lv2');
        assert.equals(30, hintDiscountPct(2.6), '2.6 → Lv3');
        assert.equals(40, hintDiscountPct(4.5), '4.5 → Lv5（Math.round 進位）');
    });

    suite.test('提示級數 Infinity 視為非有限數字，不給折扣（0%，PM 裁定 12/07）', () => {
        assert.equals(0, hintDiscountPct(Infinity), 'Infinity 應為 0%');
    });

    suite.test('累計計價：同季第 n 次學費 = 單次學費 ×（1 + 10% × n），四捨五入', () => {
        assert.equals(15, cumulativeLearnPrice('small', 1, 0), '第 1 次 15');
        assert.equals(17, cumulativeLearnPrice('small', 1, 1), '第 2 次 15×1.1=16.5 進位 17');
        assert.equals(18, cumulativeLearnPrice('small', 1, 2), '第 3 次 15×1.2=18');
        assert.equals(20, cumulativeLearnPrice('small', 1, 3), '第 4 次 15×1.3=19.5 進位 20');
        assert.equals(33, cumulativeLearnPrice('medium', 1, 1), '中檔第 2 次 30×1.1=33');
    });

    suite.test('累計計價：Lv 倍率與累計次數相乘（large Lv3 第 2 次 55×2.4×1.1 = 145.2 → 145）', () => {
        assert.equals(132, cumulativeLearnPrice('large', 3, 0), '大檔 Lv3 首次 55×2.4=132');
        assert.equals(145, cumulativeLearnPrice('large', 3, 1), '大檔 Lv3 第 2 次 145');
    });

    suite.test('累計計價：已買次數須為非負整數，否則丟錯', () => {
        assert.throws(() => cumulativeLearnPrice('small', 1, -1), '負數次數應丟錯');
        assert.throws(() => cumulativeLearnPrice('small', 1, 1.5), '小數次數應丟錯');
    });

    suite.test('單季上限：已花 + 本次價格 ≤ perSeasonSpendCap 才合格；剛好等於上限合格，多 1 不合格', () => {
        const cap = ACADEMY_SKILL_POINT_CONFIG.perSeasonSpendCap;
        assert.isTrue(withinSeasonCap(cap - 15, 15), '剛好到上限合格');
        assert.isFalse(withinSeasonCap(cap - 15, 16), '超過上限一點不合格');
        assert.isFalse(withinSeasonCap(-1, 10), '負數已花應不合格');
        assert.isFalse(withinSeasonCap(0, Number.NaN), 'NaN 價格應不合格');
    });

    suite.test('折扣後學費：Lv2（−20%）與 Lv4（−35%）換算正確，55 × 65% = 35.75 進位為 36', () => {
        assert.equals(24, discountedPrice(30, 2), '30 × 80% = 24');
        assert.equals(36, discountedPrice(55, 4), '55 × 65% = 35.75 → 36');
    });

    suite.test('折扣後學費：負數或 NaN 學費丟錯', () => {
        assert.throws(() => discountedPrice(-1, 1), '負數學費應丟錯');
        assert.throws(() => discountedPrice(NaN, 1), 'NaN 學費應丟錯');
    });

    suite.test('天花板：FP 邊界 7 ／ 10（七成恰為 7）為 true，7.01 為 false', () => {
        assert.isTrue(withinCeiling(7, 10), '7 ≤ 10 × 0.7 應為 true（容差保護）');
        assert.isFalse(withinCeiling(7.01, 10), '7.01 > 7 應為 false');
    });

    suite.test('天花板：預算 107 的臨界 74.9 為 true，74.91 為 false；預算 0 時只有花費 0 合格', () => {
        assert.isTrue(withinCeiling(74.9, 107), '74.9 應為 true（七成上限）');
        assert.isFalse(withinCeiling(74.91, 107), '74.91 應為 false');
        assert.isTrue(withinCeiling(0, 0), '預算 0 花費 0 應為 true');
        assert.isFalse(withinCeiling(1, 0), '預算 0 花費 1 應為 false');
    });

    suite.test('設定表一致性：三檔皆存在；價格倍率的 Lv 數等於 maxSkillLevel；提示折扣為 Lv1–5', () => {
        const cfg = ACADEMY_SKILL_POINT_CONFIG;
        const tierKeys = Object.keys(cfg.skillTiers).filter((k) => k !== '_note');
        assert.equals(3, tierKeys.length, '檔位應有 3 檔');
        const priceLevels = Object.keys(cfg.levelPriceMultiplier).filter((k) => /^\d+$/.test(k));
        assert.equals(cfg.maxSkillLevel, priceLevels.length, '價格倍率的 Lv 數應等於 maxSkillLevel');
        const hintLevels = Object.keys(cfg.hintDiscountByLevel).filter((k) => /^\d+$/.test(k));
        assert.equals(5, hintLevels.length, '提示折扣應有 Lv1–5 共五級');
    });

    suite.test('readAcademyPoints：舊檔缺欄回空帳本（0 點，不補起始點），合法值原樣回傳', () => {
        assert.equals(0, readAcademyPoints(undefined).balance, '缺欄回 0 點');
        assert.equals(0, readAcademyPoints(null).earned, 'null 回 0 累計');
        assert.equals(18, readAcademyPoints({ balance: 18, earned: 20, spent: 2 }).balance, '合法帳本原樣');
    });

    suite.test('readAcademyPoints：型別錯誤或 balance ≠ earned − spent 一律回空帳本', () => {
        assert.equals(0, readAcademyPoints({ balance: '5', earned: 5, spent: 0 }).balance, '字串餘額');
        assert.equals(0, readAcademyPoints({ balance: -1, earned: 0, spent: 1 }).balance, '負數餘額');
        assert.equals(0, readAcademyPoints({ balance: 9, earned: 20, spent: 2 }).balance, '對不上的帳本');
    });

    return suite;
}
