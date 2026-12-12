/**
 * AcademyBudgetDraftConsistency 單元測試：學識點預算表（assets/resources/data/academy-skill-points.json）
 * 的結構與數字一致性檢查。
 *
 * 規格來源（不在本測試讀取外部檔）：
 *   - 學府學識點預算表_草稿.json（草稿，4 季典型玩家粗估總量 107）
 *   - 學府培育機制拆解_賽馬娘對照.md §3、§4 P0 第 1 列、§5 裁定 1–3、6
 *
 * 預算總量 107 的組成（起始 20 + 訓練 29 + 期中 16 + 季事件 12 + 結業 30）以文字寫在此處作為規格，
 * 本測試以 JSON 欄位重新加總後比對，不讀草稿檔。
 */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';

interface SkillPointsDraftJson {
    startingPoints: number;
    pointsPerTraining: { STRENGTH: number; INTELLECT: number; OTHER: number; REST: number };
    midtermPoints: number;
    comingOfAgePoints: number;
    seasonEventPoints: number;
    graduationBonus: number;
    skillTiers: { small: { basePrice: number }; medium: { basePrice: number }; large: { basePrice: number } };
    levelPriceMultiplier: Record<string, number>;
    hintDiscountByLevel: Record<string, number>;
    ceilingRatio: number;
    maxSkillLevel: number;
}

function loadSkillPointsJson(): SkillPointsDraftJson {
    const filePath = path.resolve(__dirname, '../assets/resources/data/academy-skill-points.json');
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as SkillPointsDraftJson;
}

function isPositiveInteger(value: unknown): boolean {
    return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

function isNonNegativeInteger(value: unknown): boolean {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function createAcademyBudgetDraftConsistencySuite(): TestSuite {
    const suite = new TestSuite('AcademyBudgetDraftConsistency (PROG-2-10868)');

    suite.test('startingPoints 為 20（§5 裁定 1），且為正整數', () => {
        const cfg = loadSkillPointsJson();
        assert.equals(20, cfg.startingPoints, '起始學識點應為 20');
        assert.isTrue(isPositiveInteger(cfg.startingPoints), 'startingPoints 應為正整數');
    });

    suite.test('pointsPerTraining：STRENGTH=1、INTELLECT=2、OTHER=1、REST=0（智力培育給較多）', () => {
        const ppt = loadSkillPointsJson().pointsPerTraining;
        assert.equals(1, ppt.STRENGTH, '力量培育應給 1');
        assert.equals(2, ppt.INTELLECT, '智力培育應給 2');
        assert.equals(1, ppt.OTHER, '其他培育應給 1');
        assert.equals(0, ppt.REST, '休息不給點');
        assert.isTrue(ppt.INTELLECT > ppt.STRENGTH, '智力培育應多於力量培育');
    });

    suite.test('來源數字皆為非負整數（期中、季事件、結業、訓練）', () => {
        const cfg = loadSkillPointsJson();
        assert.isTrue(isPositiveInteger(cfg.midtermPoints), 'midtermPoints 應為正整數');
        assert.isTrue(isNonNegativeInteger(cfg.comingOfAgePoints), 'comingOfAgePoints 應為非負整數');
        assert.isTrue(isPositiveInteger(cfg.seasonEventPoints), 'seasonEventPoints 應為正整數');
        assert.isTrue(isPositiveInteger(cfg.graduationBonus), 'graduationBonus 應為正整數');
        assert.isTrue(isNonNegativeInteger(cfg.pointsPerTraining.REST), 'REST 應為非負整數');
        assert.isTrue(isPositiveInteger(cfg.pointsPerTraining.STRENGTH), 'STRENGTH 應為正整數');
        assert.isTrue(isPositiveInteger(cfg.pointsPerTraining.INTELLECT), 'INTELLECT 應為正整數');
        assert.isTrue(isPositiveInteger(cfg.pointsPerTraining.OTHER), 'OTHER 應為正整數');
    });

    suite.test('預算加總：4 季典型玩家 = 20 + 29 + 16 + 12 + 30 = 107（草稿規格）', () => {
        const cfg = loadSkillPointsJson();
        const training = 15 * cfg.pointsPerTraining.STRENGTH + 7 * cfg.pointsPerTraining.INTELLECT;
        const total = cfg.startingPoints + training + cfg.midtermPoints + cfg.comingOfAgePoints + 4 * cfg.seasonEventPoints + cfg.graduationBonus;
        assert.equals(107, total, '預算總量應為 107');
    });

    suite.test('學費檔位基礎價為正整數，且 small < medium < large', () => {
        const tiers = loadSkillPointsJson().skillTiers;
        assert.isTrue(isPositiveInteger(tiers.small.basePrice), 'small 基礎學費應為正整數');
        assert.isTrue(isPositiveInteger(tiers.medium.basePrice), 'medium 基礎學費應為正整數');
        assert.isTrue(isPositiveInteger(tiers.large.basePrice), 'large 基礎學費應為正整數');
        assert.isTrue(tiers.small.basePrice < tiers.medium.basePrice, 'small 應低於 medium');
        assert.isTrue(tiers.medium.basePrice < tiers.large.basePrice, 'medium 應低於 large');
    });

    suite.test('Lv 倍率覆蓋 1～maxSkillLevel，Lv1 為 1 倍，且倍率隨等級遞增', () => {
        const cfg = loadSkillPointsJson();
        assert.equals(3, cfg.maxSkillLevel, 'Lv 上限應為 3（§5 裁定 3）');
        assert.equals(1.0, cfg.levelPriceMultiplier['1'], 'Lv1 倍率應為 1.0');
        let prev = 0;
        for (let lv = 1; lv <= cfg.maxSkillLevel; lv++) {
            const mul = cfg.levelPriceMultiplier[String(lv)];
            assert.isTrue(typeof mul === 'number' && mul > 0, `Lv${lv} 倍率應為正數`);
            assert.isTrue(mul >= prev, `Lv${lv} 倍率不應低於前一級`);
            prev = mul;
        }
    });

    suite.test('師承提示折扣覆蓋 Lv1～5（版本 C：10／20／30／35／40），皆為 1～99 的整數且遞增', () => {
        const hint = loadSkillPointsJson().hintDiscountByLevel;
        const expected = [10, 20, 30, 35, 40];
        let prev = 0;
        for (let lv = 1; lv <= 5; lv++) {
            const pct = hint[String(lv)];
            assert.equals(expected[lv - 1], pct, `提示 Lv${lv} 折扣應為 ${expected[lv - 1]}%`);
            assert.isTrue(Number.isInteger(pct) && pct > 0 && pct < 100, `提示 Lv${lv} 折扣應為 1～99 的整數`);
            assert.isTrue(pct >= prev, `提示 Lv${lv} 折扣不應低於前一級`);
            prev = pct;
        }
    });

    suite.test('天花板比例為 0.7（PM 裁定 2，暫定），且在 (0, 1] 之間', () => {
        const ratio = loadSkillPointsJson().ceilingRatio;
        assert.equals(0.7, ratio, '天花板比例應為 0.7');
        assert.isTrue(ratio > 0 && ratio <= 1, 'ceilingRatio 應在 (0, 1] 內');
    });

    return suite;
}
