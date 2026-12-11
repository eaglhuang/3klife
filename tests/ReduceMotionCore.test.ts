/**
 * ReduceMotionCore.test.ts — 戰場「減少動態」核心守則（受擊位移、裝飾特效、靜態光暈／大字）
 *
 * 1. 純函式：受擊抖動與擊退歸零、裝飾特效關閉、光暈凍結、奧義大字跳過彈出段；關閉時保持原值。
 * 2. 呼叫處守門（原始碼掃描）：各裝飾特效入口、受擊路徑都讀 loadReduceMotionPref()，避免日後漏掉。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    decorativeFxEnabled, freezeFxTime, hitPushPx, hitShakeAmplitude, slamSampleTime,
} from '../assets/scripts/battle/shared/ReduceMotionGate';

const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

export function createReduceMotionCoreSuite(): TestSuite {
    const suite = new TestSuite('ReduceMotionCore (戰場減少動態核心守則)');

    suite.test('受擊震幅與擊退：減少動態時歸 0，關閉時保留原值（負值一律 0）', () => {
        assert.isTrue(hitShakeAmplitude(12, true) === 0);
        assert.isTrue(hitShakeAmplitude(12, false) === 12);
        assert.isTrue(hitShakeAmplitude(-3, false) === 0);
        assert.isTrue(hitPushPx(8, true) === 0);
        assert.isTrue(hitPushPx(8, false) === 8);
        assert.isTrue(hitPushPx(-1, false) === 0);
    });

    suite.test('裝飾特效：減少動態時不生成，關閉時生成', () => {
        assert.isTrue(decorativeFxEnabled(true) === false);
        assert.isTrue(decorativeFxEnabled(false) === true);
    });

    suite.test('光暈與循環：減少動態時凍結在指定時間，關閉時照常取樣', () => {
        assert.isTrue(freezeFxTime(0.7, true, 0.3) === 0.3);
        assert.isTrue(freezeFxTime(0.7, true) === 0);
        assert.isTrue(freezeFxTime(0.7, false, 0.3) === 0.7);
    });

    suite.test('奧義大字：減少動態時跳過彈出段（取樣時間前移），關閉時原樣', () => {
        assert.isTrue(slamSampleTime(0.1, 0.25, true) === 0.35);
        assert.isTrue(slamSampleTime(0.1, 0.25, false) === 0.1);
        assert.isTrue(slamSampleTime(0.1, -1, true) === 0.1);
    });

    suite.test('呼叫處守門：BattleJuiceFx spawn 讀減少動態偏好，光暈凍結', () => {
        const fx = read('assets/scripts/battle/views/BattleJuiceFx.ts');
        assert.isTrue(fx.includes('if (!decorativeFxEnabled(loadReduceMotionPref()) && kind !== FxKind.Burst && kind !== FxKind.Glow) return false;'), 'spawn 缺裝飾守門');
        assert.isTrue(fx.includes('freezeFxTime(s.t / s.dur, reduce, REDUCE_GLOW_FROZEN_U)'), '光暈未凍結');
    });

    suite.test('呼叫處守門：受擊路徑（Spine 疊層、3D 後備抖動、擊退 tween）都經位移歸零函式', () => {
        const spine = read('assets/scripts/battle/views/SpineGeneralOverlay.ts');
        assert.isTrue(spine.includes('hitShakeAmplitude(amplitudePx, reduce)'), 'Spine 受擊震幅缺守門');
        assert.isTrue(spine.includes('hitPushPx(pushPx, reduce)'), 'Spine 擊退缺守門');
        assert.isTrue(spine.includes('* hit.flashScale'), 'Spine 閃白未乘減少動態倍率');
        const unit = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(unit.includes('hitShakeAmplitude(amplitudeWorld / ws, loadReduceMotionPref())'), '3D 後備抖動缺守門');
        assert.isTrue(unit.includes('new Vec3(-hitPushPx(0.2 / ws.x, loadReduceMotionPref()), 0, 0)'), '3D 擊退 tween 缺守門');
    });

    suite.test('呼叫處守門：暗幕、落腳塵、落地碎屑、衝擊環、戰法循環、格子落地閃光都有入口守門', () => {
        const cast = read('assets/scripts/battle/views/CastJuiceFx.ts');
        assert.isTrue(cast.includes('private playDim(): void {\n    // 減少動態'), '暗幕缺守門');
        assert.isTrue(cast.includes('slamSampleTime(this.slamT, cfg.slam.popSec, loadReduceMotionPref())'), '大字未跳過彈出段');
        const dust = read('assets/scripts/battle/views/MoveDustEmitter.ts');
        for (const sig of ['public emit(', 'public emitDebris(', 'public emitImpactRing(']) {
            const i = dust.indexOf(sig);
            assert.isTrue(i >= 0 && dust.slice(i, i + 220).includes('decorativeFxEnabled(loadReduceMotionPref())'), `${sig} 缺守門`);
        }
        const tactic = read('assets/scripts/battle/views/TacticVfxPlayer.ts');
        const offer = tactic.indexOf('public loopOffer(');
        assert.isTrue(offer >= 0 && tactic.slice(offer, offer + 260).includes('decorativeFxEnabled(loadReduceMotionPref())'), '戰法循環缺守門');
        const board = read('assets/scripts/battle/views/BoardRenderer.ts');
        const impact = board.indexOf('public playCellImpact(');
        assert.isTrue(impact >= 0 && board.slice(impact, impact + 260).includes('decorativeFxEnabled(loadReduceMotionPref())'), '格子落地閃光缺守門');
    });

    return suite;
}
