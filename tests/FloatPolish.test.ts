/**
 * FloatPolish.test.ts — 跳字細修：減少動態、治療合併、狀態字 ×N、層級不被後到字蓋住
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    FLOAT_CALM_PEAK_MAX, FloatBurstMerger, FloatRepeatMerger, floatBurstKey, floatBurstText, floatLayerInsertIndex, floatLayerWeight,
    floatMotionFor, floatRepeatText, isFloatBurstType, isFloatRepeatType, parseFloatBurstValue, type FloatTextType,
} from '../assets/scripts/core/systems/FloatTextStyle';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createFloatPolishSuite(): TestSuite {
    const suite = new TestSuite('FloatPolish (跳字細修)');

    suite.test('減少動態：不歪斜、峰值壓低、回彈改 quadOut；關閉時原樣', () => {
        const on = floatMotionFor(true, 12, 2.0);
        assert.equals(0, on.tilt);
        assert.equals(FLOAT_CALM_PEAK_MAX, on.peakBase);
        assert.equals('quadOut', on.settleEasing);
        assert.equals(1.1, floatMotionFor(true, 0, 1.1).peakBase, '本來就小的不被拉高');
        const off = floatMotionFor(false, 12, 2.0);
        assert.equals(12, off.tilt);
        assert.equals(2.0, off.peakBase);
        assert.equals('backOut', off.settleEasing);
    });

    suite.test('治療納入連打合併，且與傷害分開計算', () => {
        assert.isTrue(isFloatBurstType('heal'));
        assert.equals(30, parseFloatBurstValue('+30'));
        assert.equals('u1|heal', floatBurstKey('u1', 'heal'));
        assert.equals('u1', floatBurstKey('u1', 'dmg_player'));
        const m = new FloatBurstMerger<string>();
        for (let i = 0; i < 4; i++) m.register(floatBurstKey('u1', 'heal'), 1000, 10, 'h' + i);
        assert.isTrue(m.check(floatBurstKey('u1', 'heal'), 1010, 5).merge);
        assert.isTrue(!m.check(floatBurstKey('u1', 'dmg_player'), 1010, 5).merge, '同單位的傷害不被治療併走');
        assert.equals('+45', floatBurstText('heal', 45));
        assert.equals('-150', floatBurstText('dmg_player', -150));
    });

    suite.test('層級權重：暴擊 > 重擊 > 傷害 > 治療 > 狀態 > 提示', () => {
        const w = (t: FloatTextType): number => floatLayerWeight(t);
        assert.isTrue(w('dmg_crit') > w('dmg_heavy'));
        assert.isTrue(w('dmg_heavy') > w('dmg_player'));
        assert.isTrue(w('dmg_player') > w('heal'));
        assert.isTrue(w('heal') > w('status_buff'));
        assert.isTrue(w('status') > w('hint'));
    });

    suite.test('層級插入：插在較重的字下面，沒有較重的就放最上層', () => {
        assert.equals(9, floatLayerInsertIndex([], 9));
        assert.equals(4, floatLayerInsertIndex([7, 4, 8], 9));
        assert.equals(9, floatLayerInsertIndex([12], 9), '索引不會超過最上層');
    });

    suite.test('狀態字 ×N：同單位同文字在視窗內併入，過期或被重用就不併', () => {
        assert.isTrue(isFloatRepeatType('status_debuff'));
        assert.isTrue(!isFloatRepeatType('dmg_player'));
        assert.equals('暈眩', floatRepeatText('暈眩', 1));
        assert.equals('暈眩 ×3', floatRepeatText('暈眩', 3));
        const m = new FloatRepeatMerger<{ startMs: number }>();
        const e = { startMs: 1000 };
        m.register('k', e);
        assert.equals(2, m.hit('k', 1100, 600, () => true)!.count);
        assert.equals(3, m.hit('k', 1200, 600, () => true)!.count);
        assert.equals(null, m.hit('k', 1700, 600, () => true), '超過視窗');
        const e2 = { startMs: 2000 };
        m.register('k', e2);
        e2.startMs = 2500; // 節點被池重用
        assert.equals(null, m.hit('k', 2550, 600, () => true));
        const e3 = { startMs: 3000 };
        m.register('k', e3);
        assert.equals(null, m.hit('k', 3100, 600, () => false), '已回收');
    });

    suite.test('接線：show 讀減少動態偏好、用層級插入、狀態字先判斷再取節點', () => {
        const src = read('assets/scripts/core/systems/FloatTextSystem.ts');
        assert.isTrue(src.includes('loadReduceMotionPref()'));
        assert.isTrue(src.includes('this.layerInsertIndex(entry)'));
        assert.isTrue(src.indexOf('this.repeat.hit(') > 0 && src.indexOf('this.repeat.hit(') < src.indexOf('const entry = this.acquireEntry(type, config);'));
        assert.isTrue(src.includes('mot.settleEasing'));
    });

    return suite;
}
