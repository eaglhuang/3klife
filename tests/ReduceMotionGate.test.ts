/**
 * ReduceMotionGate.test.ts — 戰場「減少動態」守則（PROG-2-11088）
 *
 * 1. 鏡頭震動：減少動態開啟時一律不震，關閉時允許。
 * 2. 全屏閃光：減少動態時峰值 ×0.4，關閉時原值。
 * 3. 脈動：減少動態時振幅歸 0，關閉時原值。
 * 4. 呼叫處守門（原始碼掃描）：震動入口、脈動呼叫處都讀 loadReduceMotionPref()，避免日後漏掉。
 * 5. 放招閃白（BattleJuiceFx）與 SP 條擊殺脈動（KillSpFlyIn）：減少動態時閃白 ×0.4、SP 條不縮放改一次淡亮（PROG-2-11096）。
 * 6. 減益命中特效（虛弱／恐懼上身）：減少動態時整段關掉，關閉時照播；BattleUIBridge 呼叫處守門。
 * 7. 戰鬥中途切換減少動態（PROG-2-11322）：地形循環材質脈動參數保存基礎值，偏好變更時即時重設；onDestroy 取消訂閱。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { calmParticleCount, tacticFlashPlan, calmBlockOverride, REDUCE_MOTION_BLOCK_SCALE, cameraShakeAllowed, debuffHitFxAllowed, killSpPulsePlan, reduceMotionFlashAlpha, reduceMotionPulseAmp, reduceMotionPulseParams, slideEnterProgress, unitGlowMotion, troopDeathFadeAllowed, deathFadeSec, deathSinkPx, REDUCE_MOTION_TROOP_FADE_SEC, DEATH_SINK_PX } from '../assets/scripts/battle/shared/ReduceMotionGate';

const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps;
const eqOk = (a: number, b: number, msg: string): void => assert.isTrue(near(a, b), msg);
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
        const pulseCalls = board.split('this.terrainPulseVec(TERRAIN_PULSE_BASE.').length - 1; // 四組地形材質建立時各一處
        assert.isTrue(pulseCalls === 4, `環境 shader 脈動應有 4 處守門，實際 ${pulseCalls}`);
    });

    suite.test('脈動參數四元組：減少動態時只歸 0 振幅（第 2 分量），其餘保留；關閉時原值', () => {
        const base: [number, number, number, number] = [1.8, 0.4, 0.45, 0.68];
        const on = reduceMotionPulseParams(base, true);
        assert.isTrue(near(on[0], 1.8) && on[1] === 0 && near(on[2], 0.45) && near(on[3], 0.68), JSON.stringify(on));
        const off = reduceMotionPulseParams(base, false);
        assert.isTrue(near(off[0], 1.8) && near(off[1], 0.4) && near(off[2], 0.45) && near(off[3], 0.68), JSON.stringify(off));
    });

    suite.test('戰鬥中途切換：BoardRenderer 在 onLoad 訂閱減少動態變更、onDestroy 取消訂閱，且切換時重設四組地形材質脈動', () => {
        const board = read('assets/scripts/battle/views/BoardRenderer.ts');
        assert.isTrue(board.includes('this.unsubReduceMotion = onReduceMotionChanged((enabled) => this.refreshTerrainPulse(enabled));'), '缺 onReduceMotionChanged 訂閱');
        assert.isTrue(head(board, 'onDestroy(): void {', 120).includes('this.unsubReduceMotion?.();'), 'onDestroy 缺取消訂閱');
        const refresh = head(board, 'private refreshTerrainPulse(', 900);
        for (const name of ['lightningArcFillMaterial', 'poisonFogFillMaterial', 'windVortexFillMaterial', 'iceCrystalFillMaterial']) {
            assert.isTrue(refresh.includes(name), `refreshTerrainPulse 未涵蓋 ${name}`);
        }
        assert.isTrue(refresh.includes('this.terrainPulseVec(base, reduceMotion)'), 'refreshTerrainPulse 未以基礎值重算');
    });

    suite.test('小兵死亡淡出：減少動態改短淡出（0.15 秒）、武將與關閉時照原秒數；playDeath 呼叫處守門', () => {
        assert.isTrue(troopDeathFadeAllowed(false, false), '小兵關閉時應淡出');
        assert.isTrue(troopDeathFadeAllowed(true, true), '武將不受影響');
        eqOk(deathFadeSec(false, false, 0.55), 0.55, '小兵關閉減少動態沿用原秒數');
        eqOk(deathFadeSec(true, true, 0.55), 0.55, '武將減少動態沿用原秒數');
        eqOk(deathFadeSec(false, true, 0.55), REDUCE_MOTION_TROOP_FADE_SEC, '小兵減少動態改短淡出');
        eqOk(deathFadeSec(false, true, 0.1), 0.1, '原秒數已短於短淡出時不變長');
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        const body = head(src, 'public playDeath(unitId: string): void {', 1800);
        assert.isTrue(body.includes('deathFadeSec(isGeneralAvatarUnitId(unitId), loadReduceMotionPref(), dfx.fadeSec)'), 'playDeath 缺減少動態短淡出');
        assert.isTrue(body.includes('deathTweenTargets.set(unitId'), '陣亡 tween 目標未登記');
    });

    suite.test('小兵死亡下沉：停留段不動、淡出段漸進下沉、減少動態為 0', () => {
        eqOk(deathSinkPx(0.5, 0.9, 0.55, 10, false), 0, '停留段不下沉');
        eqOk(deathSinkPx(0.9 + 0.55, 0.9, 0.55, 10, false), 10, '淡完下沉到上限');
        assert.isTrue(deathSinkPx(0.9 + 0.2, 0.9, 0.55, 10, false) < deathSinkPx(0.9 + 0.4, 0.9, 0.55, 10, false), '下沉應單調遞增');
        eqOk(deathSinkPx(1.2, 0.9, 0.55, 10, true), 0, '減少動態不下沉');
        eqOk(deathSinkPx(1.2, 0.9, 0.55, 0, false), 0, '上限 0 不下沉');
        assert.isTrue(DEATH_SINK_PX > 0, '預設下沉上限應為正');
        const src = read('assets/scripts/battle/views/SpineGeneralOverlay.ts');
        assert.isTrue(src.includes('- this.deathSink(entry)'), '骨架位置未套用下沉');
    });

    suite.test('陣亡 tween 回收競態：回收時停止、完成時 call 先檢查節點仍有效', () => {
        const src = read('assets/scripts/battle/views/UnitRenderer.ts');
        assert.isTrue(src.includes('private stopDeathTweens(unitId: string): void'), '缺停止陣亡 tween 的方法');
        const teardown = head(src, 'if (!activeIds.has(unitId) && !this.dyingUnits.has(unitId)) {', 300);
        assert.isTrue(teardown.includes('this.stopDeathTweens(unitId);'), '單位回收未停止陣亡 tween');
        const body = head(src, 'public playDeath(unitId: string): void {', 2600);
        assert.isTrue(body.includes('if (!view.worldNode.isValid) return;'), '消融完成 call 未檢查節點有效');
    });

    suite.test('特效積木：減少動態時粒子縮小、速度與發射量減弱；關閉時原樣（PROG-2-12070）', () => {
        const off = { sizeScale: 2, startSpeed: 10 };
        assert.isTrue(calmBlockOverride(off, false) === off, '關閉應原樣回傳');
        assert.isTrue(calmBlockOverride(undefined, false) === undefined, '關閉且無覆寫仍為 undefined');
        const on = calmBlockOverride({ sizeScale: 2, startSpeed: 10, rateOverTime: 20 }, true)!;
        assert.isTrue(near(on.sizeScale!, 2 * REDUCE_MOTION_BLOCK_SCALE) && near(on.startSpeed!, 10 * REDUCE_MOTION_BLOCK_SCALE) && near(on.rateOverTime!, 10), JSON.stringify(on));
        const none = calmBlockOverride(undefined, true)!;
        assert.isTrue(near(none.sizeScale!, REDUCE_MOTION_BLOCK_SCALE), '無覆寫也要縮小');
    });

    suite.test('EffectSystem.playBlock 入口套用 calmBlockOverride；收尾閃光與天氣雷閃接上 REDUCE_MOTION_FLASH_SCALE', () => {
        const eff = read('assets/scripts/core/systems/EffectSystem.ts');
        assert.isTrue(eff.includes('override = calmBlockOverride(override, loadReduceMotionPref());'), 'playBlock 缺減弱');
        const cut = read('assets/scripts/shared/cutin/cutinCore.ts');
        assert.isTrue(cut.includes('BURST_OUTRO_FLASH_PEAK * REDUCE_MOTION_FLASH_SCALE'), '收尾閃光未減弱');
        const wx = read('assets/scripts/battle/shared/BattleWeatherFx.ts');
        assert.isTrue(wx.includes('entry.flash.alpha * REDUCE_MOTION_FLASH_SCALE'), '天氣雷閃未減弱');
    });

    suite.test('戰法閃現：減少動態不滑入、暗帶 ×0.4，關閉時原樣；overlay 讀偏好並套用計畫', () => {
        const on = tacticFlashPlan(true);
        assert.isFalse(on.slide, '減少動態不應滑入');
        assert.equals(60, on.bandAlpha);
        const off = tacticFlashPlan(false);
        assert.isTrue(off.slide);
        assert.equals(150, off.bandAlpha);
        const src = read('assets/scripts/ui/core/TacticFlashOverlay.ts');
        assert.isTrue(src.includes('loadReduceMotionPref()') && src.includes('plan.bandAlpha') && src.includes('if (plan.slide)'), '戰法閃現未套計畫');
        assert.isTrue(src.includes('label.string'), '文字資訊要保留');
    });

    suite.test('粒子數量：減少動態減半且至少 1，0 維持 0，關閉時原值', () => {
        assert.equals(7, calmParticleCount(14, true));
        assert.equals(1, calmParticleCount(1, true));
        assert.equals(0, calmParticleCount(0, true));
        assert.equals(14, calmParticleCount(14, false));
    });

    suite.test('滑入：減少動態時直接定位到終點，關閉時照原進度（PROG-2-12105）', () => {
        assert.equals(1, slideEnterProgress(0.3, true));
        assert.equals(1, slideEnterProgress(0, true));
        assert.equals(0.3, slideEnterProgress(0.3, false));
    });

    suite.test('單位光暈：減少動態時不飄升、不放大；關閉時保留原飄升與縮放（PROG-2-12105）', () => {
        const on = unitGlowMotion(40, true);
        assert.equals(0, on.rise);
        assert.equals(1, on.startScale);
        assert.equals(1, on.endScale);
        const off = unitGlowMotion(40, false);
        assert.equals(40, off.rise);
        assert.equals(0.85, off.startScale);
        assert.equals(1.15, off.endScale);
    });

    suite.test('PROG-2-12105 呼叫處守門：BattleJuiceFx 光芒減半、UnitFeedbackGlow 不飄升＋峰值 ×0.4、UltCutinOverlay 半身像與速度線不滑入', () => {
        const fx = read('assets/scripts/battle/views/BattleJuiceFx.ts');
        assert.isTrue(fx.includes('const rays = calmParticleCount(spec.rays, loadReduceMotionPref());'), 'drawBurst 光芒未減半');
        assert.isTrue(fx.includes('for (let i = 0; i < rays; i++)'), 'drawBurst 光芒迴圈未改用減半後數量');
        const glow = read('assets/scripts/battle/views/UnitFeedbackGlow.ts');
        assert.isTrue(glow.includes('const motion = unitGlowMotion(spec.rise, reduce);'), '光暈未套位移計畫');
        assert.isTrue(glow.includes('reduceMotionFlashAlpha(spec.peakAlpha, reduce)'), '光暈峰值未 ×0.4');
        const ult = read('assets/scripts/ui/core/UltCutinOverlay.ts');
        assert.equals(3, ult.split('slideEnterProgress(p.introSeconds').length - 1, '半身像、速度線、色帶都要走滑入守門');
        assert.isTrue(ult.includes('reduceMotionFlashAlpha') === false, '不應在 overlay 重複乘閃光（core 已處理）');
        assert.isTrue(ult.includes('reduceMotion: reduce,') && ult.includes('args.placeholderStyle, reduce);'), 'reduce 未傳入 buildParts');
    });

    suite.test('AttackVfxPlayer 與 BuffGainEffectPool：粒子減量、閃光 ×0.4，讀 loadReduceMotionPref', () => {
        const atk = read('assets/scripts/battle/views/AttackVfxPlayer.ts');
        assert.isTrue(atk.includes('calmAttackParams(p)') && atk.includes('reduceMotionFlashAlpha(1 - k * k, f.calm)'), '攻擊特效未減弱');
        const buff = read('assets/scripts/battle/views/effects/BuffGainEffectPool.ts');
        assert.isTrue(buff.includes('loadReduceMotionPref()') && buff.includes('calmParticleCount('), '增減益粒子未減弱');
    });

    return suite;
}
