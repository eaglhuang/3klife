/**
 * AcademyInjuryEnergy.test.ts — 受傷依練習前精力分級（總PM 12/29 裁定）：
 * 精力分級邊界、開關關閉沿用 8%、心情極低倍率、受傷風險標籤由同一函式算出、網址開關解析。
 * 開關是模組內的可變物件，每案結束都還原。
 */
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_INJURY_ENERGY,
    ACADEMY_INJURY_RULES,
    createInjury,
    injuryBaseTriggerPctOf,
    injuryRiskLevelOf,
    injuryTriggerChancePct,
    isAcademyInjuryEnergyUrlOn,
    rollSprain,
} from '../assets/scripts/core/systems/nurture/AcademyInjury';

/** 在開關指定值下執行 fn，結束後還原原值 */
function withEnergySwitch(on: boolean, fn: () => void): void {
    const prev = ACADEMY_INJURY_ENERGY.enabled;
    ACADEMY_INJURY_ENERGY.enabled = on;
    try {
        fn();
    } finally {
        ACADEMY_INJURY_ENERGY.enabled = prev;
    }
}

export function createAcademyInjuryEnergySuite(): TestSuite {
    const suite = new TestSuite('AcademyInjuryEnergy');

    suite.test('精力分級邊界：19/20、39/40、59/60 落在正確檔位（開關開啟）', () => {
        withEnergySwitch(true, () => {
            assert.equals(25, injuryBaseTriggerPctOf(19), '精力 19 為 <20 檔 25%');
            assert.equals(12, injuryBaseTriggerPctOf(20), '精力 20 為 20～39 檔 12%');
            assert.equals(12, injuryBaseTriggerPctOf(39), '精力 39 為 20～39 檔 12%');
            assert.equals(4, injuryBaseTriggerPctOf(40), '精力 40 為 40～59 檔 4%');
            assert.equals(4, injuryBaseTriggerPctOf(59), '精力 59 為 40～59 檔 4%');
            assert.equals(1, injuryBaseTriggerPctOf(60), '精力 60 為 ≥60 檔 1%');
            assert.equals(1, injuryBaseTriggerPctOf(100), '精力滿為 ≥60 檔 1%');
            assert.equals(25, injuryBaseTriggerPctOf(-5), '精力負值落最低檔 25%（不拋錯）');
        });
    });

    suite.test('開關關閉時受傷機率完全沿用 8%（任何精力都一樣）', () => {
        withEnergySwitch(false, () => {
            for (const e of [0, 19, 20, 40, 60, 100]) {
                assert.equals(ACADEMY_INJURY_RULES.sprain.triggerPct, injuryBaseTriggerPctOf(e), `精力 ${e} 關閉時仍為 8%`);
            }
            assert.equals(8, injuryBaseTriggerPctOf(0), '關閉時精力 0 也是 8%');
            // 擲骰門檻沿用舊行為：roll < 0.08 命中，0.08 不命中
            const hit = rollSprain(createInjury(), 0.079, injuryBaseTriggerPctOf(0));
            const miss = rollSprain(createInjury(), 0.08, injuryBaseTriggerPctOf(0));
            assert.isTrue(hit.injuredNow, '關閉時 0.079 命中');
            assert.isFalse(miss.injuredNow, '關閉時 0.08 不命中');
        });
    });

    suite.test('心情極低（極差段）機率 ×2、低落 ×1.5、普通不變（開關開啟）', () => {
        withEnergySwitch(true, () => {
            // 極低：mood 5 → 第 0 段，倍率 2；精力 80 基礎 1% → 2%
            assert.equals(2, injuryTriggerChancePct(80, 5), '精力 80 + 極低心情 = 1% × 2');
            // 精力 19 基礎 25%，極低 → 50%（上限 100）
            assert.equals(50, injuryTriggerChancePct(19, 5), '精力 19 + 極低心情 = 25% × 2');
            // 低落：mood 20 → 第 1 段，倍率 1.5；精力 50 基礎 4% → 6%
            assert.equals(6, injuryTriggerChancePct(50, 20), '精力 50 + 低落心情 = 4% × 1.5');
            // 普通：mood 45 → 第 2 段，倍率 1
            assert.equals(12, injuryTriggerChancePct(30, 45), '精力 30 + 普通心情 = 12% 不變');
            // 精力 0 + 極低 → 25% × 2 = 50（未超過上限）
            assert.equals(50, injuryTriggerChancePct(0, 5), '精力 0 + 極低心情 = 50%');
        });
    });

    suite.test('受傷風險標籤由同一函式算出：低／中／高（含門檻邊界）', () => {
        withEnergySwitch(true, () => {
            // 低：精力 80 普通 → 1%
            assert.equals('low', injuryRiskLevelOf(injuryTriggerChancePct(80, 45)), '1% 為低');
            // 中：精力 30 普通 → 12%
            assert.equals('mid', injuryRiskLevelOf(injuryTriggerChancePct(30, 45)), '12% 為中');
            // 高：精力 10 普通 → 25%
            assert.equals('high', injuryRiskLevelOf(injuryTriggerChancePct(10, 45)), '25% 為高');
            // 門檻：<5 低、5 與 15 為中、>15 高
            assert.equals('low', injuryRiskLevelOf(4.99), '4.99 為低');
            assert.equals('mid', injuryRiskLevelOf(5), '5 為中');
            assert.equals('mid', injuryRiskLevelOf(15), '15 為中');
            assert.equals('high', injuryRiskLevelOf(15.01), '15.01 為高');
            // 標籤與擲骰用同一個機率：精力 50 低落 → 6% → 中
            assert.equals('mid', injuryRiskLevelOf(injuryTriggerChancePct(50, 20)), '4% × 1.5 = 6% 為中');
        });
    });

    suite.test('網址開關：?academyInjuryEnergy=1 才開，其餘值與缺值一律關', () => {
        assert.isTrue(isAcademyInjuryEnergyUrlOn('?academyInjuryEnergy=1'), '=1 開');
        assert.isTrue(isAcademyInjuryEnergyUrlOn('?x=2&academyInjuryEnergy=1'), '多參數中 =1 開');
        assert.isFalse(isAcademyInjuryEnergyUrlOn('?academyInjuryEnergy=0'), '=0 關');
        assert.isFalse(isAcademyInjuryEnergyUrlOn('?academyInjuryEnergy='), '空值關');
        assert.isFalse(isAcademyInjuryEnergyUrlOn('?academyInjuryEnergy'), '缺值關');
        assert.isFalse(isAcademyInjuryEnergyUrlOn(''), '沒有查詢字串關');
        assert.isFalse(isAcademyInjuryEnergyUrlOn(null), 'null 關');
    });

    return suite;
}
