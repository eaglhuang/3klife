// @spec-source → 戰鬥勝利結算畫面規格書.md (doc_spec_1605) §3 慶祝演出、實作卡 PROG-2-11577
/**
 * VictoryCelebration.test.ts — 勝利結算彩帶／勝利姿勢計畫（純邏輯）與接線守衛。
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    VICTORY_CONFETTI_MAX_SEC,
    VICTORY_FALL_DELAY_BASE_SEC,
    VICTORY_CONFETTI_MIN_SEC,
    VICTORY_CONFETTI_STATIC_COUNT,
    VICTORY_POSE_PEAK_SCALE,
    VICTORY_POSE_SEC,
    confettiEndSec,
    pickVictorySpineAnim,
    planVictoryCelebration,
    planVictoryConfetti,
    planVictoryPose,
    type VictoryConfettiConfig,
} from '../assets/scripts/core/systems/VictoryCelebrationPlan';

const ROOT = join(__dirname, '..');
const cfgJson = JSON.parse(readFileSync(join(ROOT, 'assets', 'resources', 'data', 'battle-victory-result.json'), 'utf-8'));
const CFG = cfgJson.celebration as VictoryConfettiConfig;

export function createVictoryCelebrationSuite(): TestSuite {
    const suite = new TestSuite('VictoryCelebration (勝利彩帶與主將姿勢)');

    suite.test('彩帶：預設 48 枚、低階 16 枚，節點數不超過設定上限', () => {
        assert.equals(CFG.confettiCount.default, planVictoryConfetti(CFG, false, false).length);
        assert.equals(CFG.confettiCount.lowEnd, planVictoryConfetti(CFG, false, true).length);
        assert.isTrue(planVictoryConfetti(CFG, false, false).length <= 48);
    });

    suite.test('彩帶：全部在 1.5～2.5 秒內落完並停止', () => {
        const end = confettiEndSec(planVictoryConfetti(CFG, false, false));
        assert.isTrue(end >= VICTORY_CONFETTI_MIN_SEC && end <= VICTORY_CONFETTI_MAX_SEC);
        for (const sec of [0, 1, 9]) {
            const e = confettiEndSec(planVictoryConfetti({ ...CFG, durationSec: sec }, false, false));
            assert.isTrue(e <= VICTORY_CONFETTI_MAX_SEC + 1e-9);
        }
    });

    suite.test('彩帶：尺寸放大、長條與方片混搭，約三分之一為 0.2 秒開場爆開片', () => {
        const a = planVictoryConfetti(CFG, false, false);
        assert.isTrue(a.some(s => s.shape === 'strip') && a.some(s => s.shape === 'square'));
        for (const s of a) assert.isTrue(s.w >= 13 && s.w <= 22 && s.h >= 18 && s.h <= 44);
        const burst = a.filter(s => s.burst);
        assert.equals(Math.floor(48 * 0.33), burst.length);
        for (const s of burst) assert.isTrue(s.delay >= 0.2 && s.delay < 0.3 && s.burstDx !== 0);
    });

    suite.test('彩帶：一般落下片延遲不早於基準秒數，開場 0.3 秒內只有爆開片在標題列附近', () => {
        const fall = planVictoryConfetti(CFG, false, false).filter(s => !s.burst);
        assert.isTrue(fall.length > 0);
        for (const s of fall) assert.isTrue(s.delay >= VICTORY_FALL_DELAY_BASE_SEC);
    });

    suite.test('彩帶：顏色索引都在金紅色表內、同輸入同輸出', () => {
        const a = planVictoryConfetti(CFG, false, false);
        const b = planVictoryConfetti(CFG, false, false);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        for (const s of a) assert.isTrue(s.colorIndex >= 0 && s.colorIndex < 5 && s.x >= 0 && s.x < 1);
    });

    suite.test('減少動態：彩帶改靜態點綴（不位移、固定數量），不播彈跳', () => {
        const specs = planVictoryConfetti(CFG, true, false);
        assert.equals(VICTORY_CONFETTI_STATIC_COUNT, specs.length);
        for (const s of specs) assert.isTrue(s.isStatic && s.fall === 0 && s.sway === 0 && s.spin === 0);
        assert.equals(0, confettiEndSec(specs));
        assert.equals('none', planVictoryPose(true, null).kind);
        assert.equals('none', planVictoryPose(true, 'victory').kind);
    });

    suite.test('姿勢：無 Spine 走立繪彈跳 1→1.08→1 共 0.4 秒；有勝利動畫優先播 Spine', () => {
        const bounce = planVictoryPose(false, null);
        assert.equals('bounce', bounce.kind);
        if (bounce.kind === 'bounce') {
            assert.equals(VICTORY_POSE_PEAK_SCALE, bounce.peakScale);
            assert.equals(1.08, bounce.peakScale);
            assert.equals(VICTORY_POSE_SEC, bounce.sec);
            assert.equals(0.4, bounce.sec);
        }
        const spine = planVictoryPose(false, 'cheer');
        assert.equals('spine', spine.kind);
    });

    suite.test('Spine 勝利動畫挑選：victory 優先於 cheer，都沒有回 null', () => {
        assert.equals('victory', pickVictorySpineAnim(n => n === 'victory' || n === 'cheer'));
        assert.equals('cheer', pickVictorySpineAnim(n => n === 'cheer'));
        assert.equals(null, pickVictorySpineAnim(() => false));
    });

    suite.test('只在玩家勝利時觸發：非勝利一律不產生計畫', () => {
        assert.equals(null, planVictoryCelebration(false, CFG, false, false, null));
        assert.equals(null, planVictoryCelebration(false, CFG, true, false, 'victory'));
        const plan = planVictoryCelebration(true, CFG, false, false, null);
        assert.isTrue(plan !== null && plan.confetti.length > 0);
    });

    suite.test('接線：結算窗只在 victory 版面才建勝利面板；組件讀減少動態並於停用時收回', () => {
        const popup = readFileSync(join(ROOT, 'assets', 'scripts', 'ui', 'components', 'ResultPopupComposite.ts'), 'utf-8');
        assert.isTrue(/resolveResultLayout\([^)]*\)\s*===\s*'victory'/.test(popup) || popup.includes("=== 'victory'"));
        const comp = readFileSync(join(ROOT, 'assets', 'scripts', 'ui', 'components', 'VictoryResultComposite.ts'), 'utf-8');
        assert.isTrue(comp.includes('loadReduceMotionPref()'));
        assert.isTrue(comp.includes('onDisable'));
        assert.isTrue(comp.includes("getNode('ribbonLayer')"));
    });

    return suite;
}
