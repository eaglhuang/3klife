/**
 * ReduceMotionGate.test.ts — 戰場「減少動態」守則（PROG-2-11088）
 *
 * 1. 鏡頭震動：減少動態開啟時一律不震，關閉時允許。
 * 2. 全屏閃光：減少動態時峰值 ×0.4，關閉時原值。
 * 3. 脈動：減少動態時振幅歸 0，關閉時原值。
 * 4. 呼叫處守門（原始碼掃描）：震動入口、脈動呼叫處都讀 loadReduceMotionPref()，避免日後漏掉。
 * 5. 放招閃白（BattleJuiceFx）與 SP 條擊殺脈動（KillSpFlyIn）：減少動態時閃白 ×0.4、SP 條不縮放改一次淡亮（PROG-2-11096）。
 * 6. 減益命中特效（虛弱／恐懼上身）：減少動態時整段關掉，關閉時照播；BattleUIBridge 呼叫處守門。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { cameraShakeAllowed, debuffHitFxAllowed, killSpPulsePlan, reduceMotionFlashAlpha, reduceMotionPulseAmp } from '../assets/scripts/battle/shared/ReduceMotionGate';

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;
const read = (rel: string): string => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

/** 取出 marker 起算 len 個字元的片段（方法本體開頭即可判斷入口守門）。 */
const head = (src: string, marker: string, len = 260): string => {
    const i = src.indexOf(marker);
    return i < 0 ? '' : src.slice(i, i + len);
};

export function createReduceMotionGateSuite(): TestSuite {
    const suite = new TestSuite('ReduceMotionGate (戰場減少動態守則)');

    suite.test('鏡頭震動：減少動態開啟時不震，關閉時允許', () => {
        assert.isTrue(cameraShakeAllowed(false) === true);
        assert.isTrue(cameraShakeAllowed(true) === false);
    });

    suite.test('全屏閃光：減少動態時峰值乘 0.4，關閉時原值', () => {
        assert.isTrue(near(reduceMotionFlashAlpha(0.85, true), 0.34), `${reduceMotionFlashAlpha(0.85, true)}`);
        assert.isTrue(near(reduceMotionFlashAlpha(0.85, false), 0.85));
        assert.isTrue(near(reduceMotionFlashAlpha(0, true), 0));
    });

    suite.test('脈動：減少動態時振幅歸 0，關閉時保留原值', () => {
        assert.isTrue(reduceMotionPulseAmp(0.4, true) === 0);
        assert.isTrue(near(reduceMotionPulseAmp(0.4, false), 0.4));
    });

    suite.test('SP 條擊殺回饋：減少動態時不縮放，改為一次淡亮；關閉時維持原縮放脈動', () => {
        const off = killSpPulsePlan(1.12, 0.24, false);
        assert.isTrue(off.kind === 'pulse' && near(off.scale, 1.12) && near(off.sec, 0.24), JSON.stringify(off));
        const on = killSpPulsePlan(1.12, 0.24, true);
        assert.isTrue(on.kind === 'fadeIn', JSON.stringify(on));
        assert.isTrue(on.kind === 'fadeIn' && near(on.from, 0.55) && near(on.sec, 0.24), JSON.stringify(on));
        assert.isTrue(on.kind === 'fadeIn' && on.from < 1, '淡亮起點應暗於全亮');
    });

    suite.test('入口守門：放招閃白乘減少動態倍率（×0.4）；SP 條脈動讀減少動態偏好', () => {
        const fx = read('assets/scripts/battle/views/BattleJuiceFx.ts');
        assert.isTrue(fx.includes('const reduce = loadReduceMotionPref();\n    this.flashK = reduceMotionFlashAlpha(1, reduce);'), '閃白倍率未每幀讀偏好');
        // 閃白三處（星芒、閃白光圈兩層、刀光前端）都乘 flashK，避免漏掉
        const k = fx.split('* this.flashK').length - 1;
        assert.isTrue(k === 3, `閃白應乘 flashK 3 處，實際 ${k}`);
        const sp = read('assets/scripts/battle/views/KillSpFlyIn.ts');
        assert.isTrue(sp.includes('killSpPulsePlan(this.cfg.pulse.scale, this.cfg.pulse.sec, loadReduceMotionPref())'), 'SP 條脈動缺減少動態守門');
    });

    suite.test('減益命中特效：減少動態時整段關掉，關閉時照播；呼叫處讀偏好守門', () => {
        assert.isTrue(debuffHitFxAllowed(false) === true);
        assert.isTrue(debuffHitFxAllowed(true) === false);
        const src = read('assets/scripts/battle/views/BattleUIBridge.ts');
        assert.isTrue(src.includes('if (debuffFx && debuffHitFxAllowed(loadReduceMotionPref())) this.ctx.unitRenderer?.playTacticHit('), '減益命中特效缺減少動態守門');
    });

    suite.test('入口守門：EffectSystem 的兩條震動路徑開頭都讀減少動態偏好', () => {
        const src = read('assets/scripts/core/systems/EffectSystem.ts');
        const gate = 'if (!cameraShakeAllowed(loadReduceMotionPref())) return;';
        assert.isTrue(head(src, 'public playCameraShake(').includes(gate), 'playCameraShake 缺守門');
        assert.isTrue(head(src, 'public playHitCameraShake(').includes(gate), 'playHitCameraShake 缺守門');
    });

    suite.test('命中震顫歸零看震幅參數、不限特效種類', () => {
        const atk = read('assets/scripts/battle/views/AttackVfxPlayer.ts');
        assert.isTrue(atk.includes("if (numOr(slot.p, 'impactShakePx', HIT_SHAPE_DEFAULTS.shakePx) > 0 && loadReduceMotionPref()) {"), '震顫守門條件改變');
    });

    suite.test('脈動呼叫處：邊界傷害縮放脈衝、攻擊光暈呼吸、環境 shader 脈動都讀減少動態偏好', () => {
        const unit = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(head(unit, 'const pulseScale = loadReduceMotionPref()', 120).length > 0, '邊界縮放脈衝缺守門');
        assert.isTrue(unit.includes('if (loadReduceMotionPref()) return; // 減少動態：停在靜態光暈'), '攻擊光暈呼吸缺守門');
        const board = read('assets/scripts/battle/views/BoardRenderer.ts');
        const pulseCalls = board.split('reduceMotionPulseAmp(').length - 1; // import 行不含 "("，不會被算進去
        assert.isTrue(pulseCalls === 4, `環境 shader 脈動應有 4 處守門，實際 ${pulseCalls}`);
    });

    return suite;
}
