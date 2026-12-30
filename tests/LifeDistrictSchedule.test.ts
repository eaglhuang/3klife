/**
 * LifeDistrictSchedule 測試（PROG-2-12180）
 * 獨立執行：npx ts-node --project tsconfig.test.json tests/LifeDistrictSchedule.test.ts
 */
import { assert, TestSuite } from './TestRunner';
import { createLifeRng } from '../assets/scripts/core/life/LifeClock';
import {
    LIFE_DISTRICT_SCHEDULE as D, archetypeOfOccupation, districtWeights, periodOfSlot, pickDistrict,
} from '../assets/scripts/core/life/LifeDistrictSchedule';
import pool from '../assets/resources/data/life-civilian-pool.json';

export function createLifeDistrictScheduleSuite(): TestSuite {
    const suite = new TestSuite('LifeDistrictSchedule (全城作息 PROG-2-12180)');

    suite.test('資料完整：每個原型 5 個時段、分區都在清單內、權重為正整數', () => {
        for (const [name, a] of Object.entries(D.archetypes)) {
            for (const p of D.periods) {
                const w = a[p];
                assert.isTrue(!!w && Object.keys(w).length > 0, `${name}.${p} 缺資料`);
                for (const [id, v] of Object.entries(w)) {
                    assert.isTrue(D.districts.includes(id), `${name}.${p} 未知分區 ${id}`);
                    assert.isTrue(Number.isInteger(v) && v > 0, `${name}.${p}.${id} 權重`);
                }
            }
        }
        for (const arch of Object.values(D.occupationArchetype)) assert.isTrue(!!D.archetypes[arch], `未知原型 ${arch}`);
    });

    suite.test('路人池 40 種職業皆有對應原型', () => {
        for (const o of (pool as { occupations: Array<{ id: string }> }).occupations) {
            assert.isTrue(o.id in D.occupationArchetype, `職業 ${o.id} 未配原型`);
        }
    });

    suite.test('時段對應與早午晚落點不同：官員早上在官府、夜裡在豪宅；士兵夜在城牆／軍營', () => {
        assert.equals('morning', periodOfSlot(1));
        assert.equals('noon', periodOfSlot(3));
        assert.equals('night', periodOfSlot(7));
        assert.isTrue('gov' in districtWeights('official', 2), '官員上午去官府');
        assert.isTrue('mansion' in districtWeights('official', 6), '官員夜裡回豪宅');
        assert.isTrue('wall' in districtWeights('soldier', 7), '士兵夜裡守城牆');
        assert.equals('vendor', archetypeOfOccupation('tofu_seller'));
        assert.equals('wanderer', archetypeOfOccupation('不存在'));
    });

    suite.test('pickDistrict：確定性、受 available 限制、全無則退回 fallback', () => {
        const a = pickDistrict('vendor', 3, createLifeRng(7));
        assert.equals(a, pickDistrict('vendor', 3, createLifeRng(7)));
        const only = new Set(['market']);
        for (let i = 0; i < 20; i++) assert.equals('market', pickDistrict('vendor', 3, createLifeRng(i), { available: only }));
        assert.equals('street', pickDistrict('vendor', 3, createLifeRng(1), { available: new Set(['cave']) }));
        assert.equals('plaza', pickDistrict('vendor', 3, createLifeRng(1), { available: new Set(['cave']), fallbackDistrict: 'plaza' }));
    });
    return suite;
}

if (require.main === module) {
    createLifeDistrictScheduleSuite()
        .run()
        .then((results) => {
            let failed = 0;
            for (const r of results) {
                console.log(`[${r.passed ? 'PASS' : 'FAIL'}] ${r.caseName}${r.passed ? '' : ' -> ' + r.error}`);
                if (!r.passed) failed++;
            }
            console.log(`\n${results.length - failed}/${results.length} passed`);
            process.exit(failed === 0 ? 0 : 1);
        });
}
