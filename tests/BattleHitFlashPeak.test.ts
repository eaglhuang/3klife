/**
 * 閃白強度上限（peak）與總 PM 12/15 指定數值：命中 0.06 秒 70%、爆擊 0.1 秒 100%
 */
import { assert, TestSuite } from './TestRunner';
import { hitFlashStrength } from '../assets/scripts/battle/views/BattlePresentationTiming';
import juiceJson from '../assets/resources/data/battle-juice.json';

const near = (actual: number, expected: number, msg: string): void => assert.isTrue(Math.abs(actual - expected) < 1e-9, `${msg}：期望 ${expected}，實際 ${actual}`);

export function createBattleHitFlashPeakSuite(): TestSuite {
    const suite = new TestSuite('BattleHitFlashPeak（閃白強度上限）');

    suite.test('peak 0.7：閃白當格強度為 70%，不超過上限', () => {
        near(hitFlashStrength(0, 0, { holdFrames: 0, fadeSec: 0.06, fadePower: 2, peak: 0.7 }), 0.7, '命中當格');
    });

    suite.test('未給 peak 時維持全白（100%）', () => {
        near(hitFlashStrength(0, 0, { holdFrames: 2, fadeSec: 0.05, fadePower: 2 }), 1, '舊曲線當格');
    });

    suite.test('peak 0.7：淡出到 fadeSec 結束時為 0', () => {
        near(hitFlashStrength(0, 0.06, { holdFrames: 0, fadeSec: 0.06, fadePower: 2, peak: 0.7 }), 0, '淡出結束');
    });

    suite.test('battle-juice.json：命中閃白 0.06 秒 70%、爆擊閃白 0.1 秒 100%', () => {
        const flash = (juiceJson as unknown as { flash: Record<string, { fadeSec: number; peak?: number; holdFrames: number }> }).flash;
        near(flash.normal.fadeSec, 0.06, '命中閃白時長');
        near(flash.normal.peak ?? -1, 0.7, '命中閃白強度');
        near(flash.crit.fadeSec, 0.1, '爆擊閃白時長');
        near(flash.crit.peak ?? -1, 1, '爆擊閃白強度');
        near(flash.normal.holdFrames, 0, '命中停留格');
    });

    return suite;
}
