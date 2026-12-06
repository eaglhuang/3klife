/**
 * 季末府庫發薪（settleSeasonPayroll）稽核測試（12/06 發薪邏輯審查）
 *
 * 驗證：府庫足額、府庫不足（欠薪）、連續多季（欠薪累積與警告→下野）、
 * 欠薪紀錄經存檔往返後再推季、欠薪原因以判定當下的黃金餘額為準。
 * 純邏輯，不依賴 cc；由 run-cli.ts 掃描 tests/*.test.ts 自動註冊。
 */
import { assert, TestSuite } from './TestRunner';
import { runSeasonPayroll, settleSeasonPayroll } from '../assets/scripts/core/economy/SeasonPayrollRule';
import type { PayrollPerson, SeasonPayrollConfig, SeasonPayrollSettleInput } from '../assets/scripts/core/economy/SeasonPayrollRule';
import { normalizeSalaryLedger } from '../assets/scripts/core/systems/GeneralSalary';
import { salaryOfRank } from '../assets/scripts/core/systems/GeneralSalary';

const CONFIG: SeasonPayrollConfig = {
    unpaidLoyaltyPenalty: 2,
    reliefGiftLoyalty: 3,
    grainPerRank: 1,
    commerceTaxPercent: 0,
    startingSeasons: 2,
    departLoyaltyThreshold: 20,
    departChancePercent: 100,
};

function person(id: string, overrides: Partial<PayrollPerson> = {}): PayrollPerson {
    return { id, name: id, rank: 1, canDesert: true, isGacha: false, loyalty: 50, arrears: 0, warned: false, ...overrides };
}

function settle(
    people: PayrollPerson[],
    gold: number,
    food: number,
    rollOf: (id: string) => number = () => 0,
    config: SeasonPayrollConfig = CONFIG,
    season = 1,
) {
    const input: SeasonPayrollSettleInput = {
        eventId: `payroll:${season}`,
        season,
        timestamp: 1,
        economy: { treasury: { gold, grain: 0 }, personalGold: {} },
        food,
        people,
        config,
        rollOf,
    };
    return settleSeasonPayroll(input);
}

export function createSeasonPayrollSettleAuditSuite(): TestSuite {
    const suite = new TestSuite('SeasonPayrollSettle 稽核 (12/06 發薪邏輯)');

    suite.test('府庫足額：全員領薪、無欠薪、無扣忠誠、商業稅入府庫', () => {
        const people = [person('a', { rank: 1 }), person('b', { rank: 2 })];
        const totalGold = salaryOfRank(1) + salaryOfRank(2);
        const res = settle(people, 1_000_000, 1_000);
        assert.equals(0, res.unpaid.length);
        assert.equals(0, res.loyaltyDeltas.length);
        assert.equals(totalGold, res.paidGold);
        assert.equals(1_000_000 - totalGold, res.economy.treasury.gold);
        assert.equals(0, res.economy.treasury.grain);
        assert.equals(1_000 - (1 + 2) * CONFIG.grainPerRank, res.food);
    });

    suite.test('商業稅：taxGold 依薪水總額 × 百分比計入府庫黃金', () => {
        const people = [person('a', { rank: 1 })];
        const cfg = { ...CONFIG, commerceTaxPercent: 110 };
        const res = settle(people, 0, 1_000, () => 0, cfg);
        assert.equals(Math.floor((salaryOfRank(1) * 110) / 100), res.taxGold);
        // 府庫只有稅入，應足以付這位武將的黃金薪水（稅 ≥ 薪水）
        assert.equals(0, res.unpaid.length);
    });

    suite.test('府庫不足：欠薪者扣忠誠、arrears 記 1、低忠誠者進入警告', () => {
        const people = [person('a', { rank: 1, loyalty: 10 })];
        const res = settle(people, 0, 1_000);
        assert.equals(1, res.unpaid.length);
        assert.equals('gold-short', res.unpaid[0].reason);
        assert.equals(JSON.stringify([{ id: 'a', delta: -CONFIG.unpaidLoyaltyPenalty }]), JSON.stringify(res.loyaltyDeltas));
        assert.equals(1, res.arrears['a']);
        assert.equals(JSON.stringify(['a']), JSON.stringify(res.warned));
        assert.equals(JSON.stringify(['a']), JSON.stringify(res.warnedNow));
        assert.equals(0, res.departed.length);
    });

    suite.test('欠薪原因以輪到該武將當下的黃金餘額為準（前段已付、後段仍足額者不誤判）', () => {
        // 名冊順序：A 缺糧（黃金夠）、B 只領黃金；A 欠薪時黃金仍足，之後 B 領走黃金
        const payroll = runSeasonPayroll({
            eventId: 'R-1',
            season: 1,
            timestamp: 1,
            state: { treasury: { gold: 50, grain: 0 }, personalGold: {} },
            foodToGrainRate: 10,
            food: [],
            marketBatches: [],
            roster: [
                { generalId: 'A', salaryGold: 10, salaryGrain: 5 },
                { generalId: 'B', salaryGold: 45 },
            ],
            params: { unpaidLoyaltyPenalty: 2, reliefGiftLoyalty: 3 },
        });
        assert.equals(true, payroll.ok);
        if (!payroll.ok) return;
        assert.equals(1, payroll.unpaid.length);
        assert.equals(false, payroll.unpaid[0].goldShort);
        // 季末黃金只剩 5 < A 的 10，舊邏輯會誤判為黃金不足；新邏輯仍應為糧不足
        assert.equals(5, payroll.state.treasury.gold);
    });

    suite.test('連續多季：欠薪 → 警告 → 仍欠且忠誠偏低 → 依機率下野（下野者不再累積欠薪）', () => {
        const p1 = person('a', { rank: 1, loyalty: 10 });
        const s1 = settle([p1], 0, 1_000, () => 0, CONFIG, 1);
        assert.equals(JSON.stringify(['a']), JSON.stringify(s1.warnedNow));

        // 第 2 季：已警告、忠誠仍 ≤ 門檻、仍欠薪；機率 100% 必定下野
        const p2 = person('a', { rank: 1, loyalty: 8, arrears: s1.arrears['a'], warned: true });
        const s2 = settle([p2], 0, 1_000, () => 0.5, CONFIG, 2);
        assert.equals(JSON.stringify(['a']), JSON.stringify(s2.departed));
        assert.equals(undefined, s2.arrears['a']);
        assert.equals(0, s2.warnedNow.length);
    });

    suite.test('警告後未下野（機率門檻不足）：仍保留警告，欠薪季數續增', () => {
        const cfg = { ...CONFIG, departChancePercent: 50 };
        const p2 = person('a', { rank: 1, loyalty: 8, arrears: 1, warned: true });
        const s2 = settle([p2], 0, 1_000, () => 0.9, cfg, 2);
        assert.equals(0, s2.departed.length);
        assert.equals(JSON.stringify(['a']), JSON.stringify(s2.warnedNow));
        assert.equals(2, s2.arrears['a']);
    });

    suite.test('欠薪後又足額領薪：欠薪季數與警告清除', () => {
        const p = person('a', { rank: 1, loyalty: 10, arrears: 2, warned: true });
        const res = settle([p], 1_000_000, 1_000, () => 0, CONFIG, 3);
        assert.equals(0, res.unpaid.length);
        assert.equals(0, res.warnedNow.length);
        assert.equals(undefined, res.arrears['a']);
    });

    suite.test('轉蛋名將與主將不下野（canDesert=false），仍照常扣欠薪紀錄', () => {
        const p = person('lead', { rank: 1, loyalty: 1, arrears: 1, warned: true, canDesert: false });
        const res = settle([p], 0, 1_000, () => 0);
        assert.equals(0, res.departed.length);
        assert.equals(0, res.warnedNow.length);
        assert.equals(2, res.arrears['lead']);
    });

    suite.test('存檔往返：warned 與 arrears 經 normalizeSalaryLedger 保留，讀檔後再推季仍會下野', () => {
        const s1 = settle([person('a', { rank: 1, loyalty: 10 })], 0, 1_000, () => 0, CONFIG, 1);
        // 模擬存檔（GameSession 寫入的欄位）→ JSON → 讀檔正規化
        const saved = JSON.parse(JSON.stringify({ arrears: s1.arrears, lastSettledSeason: 1, warned: s1.warnedNow }));
        const loaded = normalizeSalaryLedger(saved);
        assert.equals(JSON.stringify(['a']), JSON.stringify(loaded.warned));
        const s2 = settle([person('a', { rank: 1, loyalty: 8, arrears: loaded.arrears['a'], warned: (loaded.warned ?? []).includes('a') })], 0, 1_000, () => 0, CONFIG, 2);
        assert.equals(JSON.stringify(['a']), JSON.stringify(s2.departed));
    });

    suite.test('同季重複結算由 GameSession 以 lastSettledSeason 擋下；純函式本身對同季輸入結果確定（可重現）', () => {
        const people = [person('a', { rank: 1, loyalty: 10 })];
        const r1 = settle(people, 0, 1_000, () => 0.3, CONFIG, 5);
        const r2 = settle(people, 0, 1_000, () => 0.3, CONFIG, 5);
        assert.equals(JSON.stringify(r1), JSON.stringify(r2));
    });

    return suite;
}
