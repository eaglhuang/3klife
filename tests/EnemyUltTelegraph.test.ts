// 戰場 UX 第 3 項：敵方奧義預告圈的純邏輯測試（時長、影格、減少動態效果、設定回退）
import {
    ENEMY_ULT_TELEGRAPH_DEFAULTS,
    enemyUltTelegraphSteps,
    readReduceMotionFlag,
    resolveEnemyUltTelegraphConfig,
} from '../assets/scripts/battle/shared/EnemyUltTelegraph';
import telegraphJson from '../assets/resources/data/enemy-ult-telegraph.json';
import { TestSuite, assert } from './TestRunner';

const sumSec = (steps: Array<{ sec: number }>): number => steps.reduce((acc, s) => acc + s.sec, 0);
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;

export function createEnemyUltTelegraphSuite(): TestSuite {
    const suite = new TestSuite('EnemyUltTelegraph');

    suite.test('JSON 設定通過檢查且與預設一致', () => {
        const cfg = resolveEnemyUltTelegraphConfig(telegraphJson);
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.durationSec, cfg.durationSec);
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.pulseCount, cfg.pulseCount);
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.reduceMotionAlpha, cfg.reduceMotionAlpha);
    });

    suite.test('一般模式：脈衝段數＝pulseCount，最後一段淡出到透明，總時長＝durationSec', () => {
        const cfg = resolveEnemyUltTelegraphConfig(telegraphJson);
        const steps = enemyUltTelegraphSteps(cfg, false);
        assert.equals(cfg.pulseCount + 1, steps.length);
        assert.isTrue(near(sumSec(steps), cfg.durationSec));
        const last = steps[steps.length - 1];
        assert.equals(0, last.alpha);
        assert.isTrue(near(last.sec, cfg.fadeSec));
        for (let i = 0; i < cfg.pulseCount; i++) {
            assert.equals(cfg.ringScaleFrom, steps[i].scaleFrom);
            assert.equals(cfg.ringScaleTo, steps[i].scaleTo);
            assert.equals(cfg.maxAlpha, steps[i].alpha);
        }
    });

    suite.test('減少動態效果：不做縮放脈衝（起迄皆為終點）、靜態透明度為 reduceMotionAlpha，總時長不變', () => {
        const cfg = resolveEnemyUltTelegraphConfig(telegraphJson);
        const steps = enemyUltTelegraphSteps(cfg, true);
        assert.equals(2, steps.length);
        assert.equals(cfg.ringScaleTo, steps[0].scaleFrom);
        assert.equals(cfg.ringScaleTo, steps[0].scaleTo);
        assert.equals(cfg.reduceMotionAlpha, steps[0].alpha);
        assert.isTrue(near(sumSec(steps), cfg.durationSec));
    });

    suite.test('缺欄位或數值不合理時回退預設，不拋錯', () => {
        const cfg = resolveEnemyUltTelegraphConfig({ durationSec: 'x', pulseCount: 99, color: [1, 2], anchor: 'bad' });
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.durationSec, cfg.durationSec);
        assert.equals(4, cfg.pulseCount);
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.color[0], cfg.color[0]);
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.anchor[1], cfg.anchor[1]);
        const empty = resolveEnemyUltTelegraphConfig(null);
        assert.equals(ENEMY_ULT_TELEGRAPH_DEFAULTS.maxAlpha, empty.maxAlpha);
    });

    suite.test('淡出秒數不超過總時長一半，避免脈衝段被吃光', () => {
        const cfg = resolveEnemyUltTelegraphConfig({ durationSec: 0.2, fadeSec: 5 });
        assert.isTrue(cfg.fadeSec <= cfg.durationSec * 0.5 + 1e-9);
    });

    suite.test('減少動態效果旗標只認 localStorage 的 3klife.reduceMotion', () => {
        const mk = (v: string | null) => ({ getItem: (k: string) => (k === '3klife.reduceMotion' ? v : null) });
        assert.isTrue(readReduceMotionFlag(mk('1')));
        assert.isTrue(readReduceMotionFlag(mk('true')));
        assert.isFalse(readReduceMotionFlag(mk('0')));
        assert.isFalse(readReduceMotionFlag(mk(null)));
        assert.isFalse(readReduceMotionFlag(null));
        assert.isFalse(readReduceMotionFlag({ getItem: () => { throw new Error('denied'); } }));
    });

    return suite;
}
