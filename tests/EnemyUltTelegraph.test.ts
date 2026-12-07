// 戰場 UX 第 3 項：敵方奧義預告圈的純邏輯測試（時長、影格、減少動態效果、設定回退）
import {
    ENEMY_ULT_TELEGRAPH_DEFAULTS,
    enemyUltTelegraphSteps,
    createSettleSlot,
    resolveEnemyUltTelegraphConfig,
    resolveTelegraphCenter,
    telegraphTopBarBottomY,
} from '../assets/scripts/battle/shared/EnemyUltTelegraph';
import * as fs from 'fs';
import * as path from 'path';
import { REDUCE_MOTION_KEY, loadReduceMotionPref } from '../assets/scripts/core/systems/BattleSettingsView';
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

    suite.test('錨點後備落在棋盤右上區域，且在頂列按鈕區之下', () => {
        const cfg = resolveEnemyUltTelegraphConfig(telegraphJson);
        assert.isTrue(cfg.anchor[0] >= 0.5, 'x 在右半');
        assert.isTrue(cfg.anchor[1] >= 0.5, 'y 由下往上算，在上半');
        assert.isTrue(cfg.anchor[1] <= 1 - cfg.topBarHeightRatio, '不在頂列內');
        assert.isTrue(ENEMY_ULT_TELEGRAPH_DEFAULTS.anchor[1] <= 1 - ENEMY_ULT_TELEGRAPH_DEFAULTS.topBarHeightRatio);
    });

    suite.test('圓心：有敵將單位座標就用它，取不到或非有限數才退回比例', () => {
        const cfg = resolveEnemyUltTelegraphConfig(telegraphJson);
        const p = resolveTelegraphCenter(cfg, 1000, 500, 0.5, 0.5, { x: 123, y: 10 });
        assert.equals(123, p.x);
        assert.equals(10, p.y);
        const fb = resolveTelegraphCenter(cfg, 1000, 500, 0.5, 0.5, null);
        assert.isTrue(near(fb.x, (cfg.anchor[0] - 0.5) * 1000));
        assert.isTrue(near(fb.y, (cfg.anchor[1] - 0.5) * 500));
        const bad = resolveTelegraphCenter(cfg, 1000, 500, 0.5, 0.5, { x: NaN, y: 1 });
        assert.isTrue(near(bad.x, fb.x));
    });

    suite.test('圓心（含圈半徑）不得落在頂列按鈕矩形內：目標、後備、極端錨點都成立', () => {
        const cfg = resolveEnemyUltTelegraphConfig(telegraphJson);
        for (const [w, h] of [[1920, 1080], [812, 375]] as const) {
            const barBottom = telegraphTopBarBottomY(cfg, h, 0.5);
            const radius = Math.min(w, h) * cfg.sizeRatio / 2;
            const cases = [
                resolveTelegraphCenter(cfg, w, h, 0.5, 0.5, null, radius),
                resolveTelegraphCenter(cfg, w, h, 0.5, 0.5, { x: 0.4 * w, y: 0.49 * h }, radius),
                resolveTelegraphCenter(cfg, w, h, 0.5, 0.5, { x: 0.4 * w, y: h / 2 }, radius),
                resolveTelegraphCenter({ anchor: [0.9, 0.99], topBarHeightRatio: cfg.topBarHeightRatio }, w, h, 0.5, 0.5, null, radius),
            ];
            for (const c of cases) {
                assert.isTrue(c.y + radius <= barBottom + 1e-9, `圈上緣在頂列之下 ${w}x${h} y=${c.y}`);
            }
            const fb = cases[0];
            assert.isTrue(fb.x > 0 && fb.y > 0, '後備在棋盤右上區域（中心之右、之上）');
        }
    });

    suite.test('頂列下緣：置中錨點時為 h/2 − 頂列高', () => {
        assert.isTrue(near(telegraphTopBarBottomY({ topBarHeightRatio: 0.14 }, 1000, 0.5), 500 - 140));
    });

    suite.test('等待收尾槽：settle 會 resolve 等待中的 Promise，可重複呼叫；重新 arm 先放掉上一個', () => {
        const slot = createSettleSlot();
        let a = 0;
        let b = 0;
        slot.arm(() => { a++; });
        assert.isTrue(slot.pending);
        slot.arm(() => { b++; });
        assert.equals(1, a, '重播時上一個先 resolve');
        slot.settle();
        slot.settle();
        assert.equals(1, b);
        assert.isFalse(slot.pending);
        slot.settle();
        assert.equals(1, a);
    });

    suite.test('View 與接線：節點設 layer、stop 會 settle、戰場重置呼叫 stop、減少動態走共用 loadReduceMotionPref', () => {
        const root = path.join(__dirname, '../assets/scripts');
        const fx = fs.readFileSync(path.join(root, 'battle/views/EnemyUltTelegraphFx.ts'), 'utf8');
        assert.isTrue(fx.includes('node.layer = parent.layer'));
        assert.isTrue(/public stop\(\)[\s\S]*this\.settle\.settle\(\)/.test(fx));
        assert.isFalse(fx.includes('fillColor.set('), '不要改 getter 回傳的顏色物件');
        const bridge = fs.readFileSync(path.join(root, 'battle/views/BattleUIBridge.ts'), 'utf8');
        assert.isTrue(bridge.includes('this.enemyUltTelegraph.stop()'));
        assert.isTrue(bridge.includes('getGeneralUiWorldPosition?.(Faction.Enemy)'));
        assert.isFalse(bridge.includes('enemyPortraitNode'), '敵將頭像節點不存在，不可再依賴');
        assert.isTrue(bridge.includes('loadReduceMotionPref()'));
    });

    suite.test('減少動態：共用 loadReduceMotionPref 認 3klife.reduceMotion 的 1 與 true', () => {
        const g = globalThis as { localStorage?: unknown };
        const saved = g.localStorage;
        const store = new Map<string, string>();
        g.localStorage = { getItem: (k: string) => (store.has(k) ? store.get(k)! : null) };
        try {
            assert.isFalse(loadReduceMotionPref());
            store.set(REDUCE_MOTION_KEY, '1');
            assert.isTrue(loadReduceMotionPref());
            store.set(REDUCE_MOTION_KEY, 'true');
            assert.isTrue(loadReduceMotionPref());
            store.set(REDUCE_MOTION_KEY, 'on');
            assert.isFalse(loadReduceMotionPref());
        } finally {
            g.localStorage = saved;
        }
    });

    return suite;
}
