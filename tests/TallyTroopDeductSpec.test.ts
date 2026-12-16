/**
 * TallyTroopDeductSpec.test.ts — 虎符出陣實扣兵力對照規格（虎符戰場召喚糧草消耗矩陣規格書 §2.1）
 * 純邏輯：只驗投入兵力查表；糧草矩陣目前與規格不一致，本檔不斷言糧草數值（見 PR 說明）。
 */
import { TestSuite, assert } from './TestRunner';
import { getDeployCost, getFieldDeployTroopCost, TALLY_TROOP_COST } from '../assets/scripts/core/systems/SortieDeploy';

/** 規格 §2.1 投入兵力表（R 1200、SR 1300、SSR 1400、UR 1500；星級不影響） */
const SPEC_TROOP_COST: Readonly<Record<string, number>> = { R: 1200, SR: 1300, SSR: 1400, UR: 1500 };

export function createTallyTroopDeductSpecSuite(): TestSuite {
    const suite = new TestSuite('TallyTroopDeductSpec (虎符實扣兵力對照規格 §2.1)');

    suite.test('出陣扣兵：各品質投入兵力與規格 §2.1 一致，且星級不影響', () => {
        for (const quality of Object.keys(SPEC_TROOP_COST)) {
            for (const star of [1, 2, 3]) {
                const cost = getDeployCost({ troopType: 'infantry', tally: { quality, star } });
                assert.equals(SPEC_TROOP_COST[quality], cost.troopCost, `${quality} ${star} 星投入兵力`);
            }
        }
    });

    suite.test('出陣扣兵：TALLY_TROOP_COST 常數與規格 §2.1 完全相同', () => {
        for (const quality of Object.keys(SPEC_TROOP_COST)) {
            assert.equals(SPEC_TROOP_COST[quality], TALLY_TROOP_COST[quality], `${quality} 常數`);
        }
    });

    suite.test('出陣扣兵：戰場部署（tallyTier）與出陣編制（tally）同一來源，扣兵值一致', () => {
        for (const quality of Object.keys(SPEC_TROOP_COST)) {
            const sortie = getDeployCost({ troopType: 'infantry', tally: { quality, star: 1 } }).troopCost;
            const field = getFieldDeployTroopCost('infantry', false, quality);
            assert.equals(sortie, field, `${quality} 出陣與戰場扣兵不一致`);
        }
    });

    suite.test('出陣扣兵：查不到的品質退回 R 的 1200，不會扣成 0 或 NaN', () => {
        assert.equals(1200, getDeployCost({ troopType: 'infantry', tally: { quality: 'XX', star: 1 } }).troopCost);
        assert.equals(1200, getFieldDeployTroopCost('infantry', false, 'XX'));
    });

    return suite;
}
