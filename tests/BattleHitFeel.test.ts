/**
 * BattleHitFeel — 戰鬥手感數值（總 PM 12/15）：受擊延遲、重擊頓格、受擊音量倍率
 */
import { assert, TestSuite } from './TestRunner';
import { BATTLE_HIT_FEEL, heavyCritHitStopExtraSec, hitVolumeScale } from '../assets/scripts/battle/shared/BattleHitFeel';
import { BATTLE_VISUAL_TIMING } from '../assets/scripts/battle/views/BattlePresentationTiming';

const near = (actual: number, expected: number, msg: string): void => assert.isTrue(Math.abs(actual - expected) < 1e-9, `${msg}：期望 ${expected}，實際 ${actual}`);

export function createBattleHitFeelSuite(): TestSuite {
    const suite = new TestSuite('BattleHitFeel（戰鬥手感數值）');

    suite.test('數值符合總 PM 指定：受擊延遲 0.05 秒、重擊額外頓格 0.06 秒', () => {
        near(BATTLE_HIT_FEEL.recoilStartDelaySec, 0.05, '受擊延遲');
        near(BATTLE_HIT_FEEL.heavyCritHitStopExtraSec, 0.06, '重擊頓格');
    });

    suite.test('音量倍率符合指定：普通受擊 −10%、爆擊與放招 +20%、UI 提示音 −20%', () => {
        near(BATTLE_HIT_FEEL.volume.normalHit, 0.9, '普通受擊');
        near(BATTLE_HIT_FEEL.volume.critOrUltHit, 1.2, '爆擊或放招');
        near(BATTLE_HIT_FEEL.volume.uiCue, 0.8, 'UI 提示音');
    });

    suite.test('受擊延遲實際套用到 BATTLE_VISUAL_TIMING', () => {
        near(BATTLE_VISUAL_TIMING.recoilStartDelaySec, BATTLE_HIT_FEEL.recoilStartDelaySec, '受擊延遲接線');
    });

    suite.test('hitVolumeScale：爆擊或放招用 critOrUltHit，其餘用 normalHit', () => {
        near(hitVolumeScale(true), 1.2, '爆擊或放招');
        near(hitVolumeScale(false), 0.9, '普通受擊');
    });

    suite.test('heavyCritHitStopExtraSec：重擊或爆擊才加頓格，其餘為 0', () => {
        near(heavyCritHitStopExtraSec(true), 0.06, '重擊或爆擊');
        near(heavyCritHitStopExtraSec(false), 0, '一般受擊');
    });

    return suite;
}
