/**
 * OutingFork.test.ts — 出巡岔路（段與段之間二選一，草案規則）。
 */
import { TestSuite, assert } from './TestRunner';
import { applyLane, forkOpen, LANE_SHIFT } from '../assets/scripts/core/outing/OutingFork';
import { chooseOption, currentCard, startRun, successRate, type OutingActor } from '../assets/scripts/core/outing/OutingStageFlow';
import { OutingCardPool } from '../assets/scripts/core/outing/OutingCardPool';

const bold: OutingActor = { name: '張飛', personality: 'bold', stats: { str: 95, lea: 70, int: 40, cha: 50 } };

export function createOutingForkSuite(): TestSuite {
    const suite = new TestSuite('OutingFork (出巡岔路)');

    suite.test('第一段前不問岔路；段與段之間才問；選完同一段不再問', () => {
        const run = startRun('m', 's', 'H', 'far');
        assert.isFalse(forkOpen(run));
        const picked = { ...run, stageIndex: 1 };
        assert.isTrue(forkOpen(picked));
        const after = applyLane(picked, 'steady');
        assert.isFalse(forkOpen(after));
    });

    suite.test('穩行 +5%、險行 −10%，只加在下一段的判定', () => {
        const pool = { get: () => undefined } as unknown as OutingCardPool;
        void pool;
        const base = { ...startRun('m', 's', 'H', 'mid'), stageIndex: 1 };
        const option = { key: 'A', label: 'x', effectsText: '', grants: [], requires: [] };
        const r0 = successRate(bold, base, option);
        const steady = applyLane(base, 'steady');
        const wild = applyLane(base, 'wild');
        assert.isTrue(Math.abs(successRate(bold, steady, option) - (r0 + LANE_SHIFT.steady)) < 1e-9 || successRate(bold, steady, option) === 0.95);
        assert.isTrue(successRate(bold, wild, option) < r0);
    });

    suite.test('判定後 rateShift 歸零：下一段不沿用岔路加減', () => {
        const base = { ...startRun('m', 's', 'H', 'far'), stageIndex: 1 };
        const option = { key: 'A', label: 'x', effectsText: '', grants: [], requires: [] };
        const card = { id: 'T', family: 'H' as const, role: 'single' as const, title: 't', desc: 'd', options: [option] };
        const next = chooseOption(card, 'A', bold, applyLane(base, 'wild'));
        assert.equals(0, next.rateShift ?? 0);
        assert.isTrue(forkOpen({ ...next, stageIndex: next.stageIndex + 0 }) || next.stageIndex === 2);
    });

    return suite;
}
