/**
 * FloatBurstMerge.test.ts — 同單位短時間連打：最多同時 4 個字，超過併入總和（dmgtext-stack）
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { FLOAT_BURST_MAX_SHOWN, FLOAT_BURST_WINDOW_MS, FloatBurstMerger, isFloatBurstType, parseFloatBurstValue } from '../assets/scripts/core/systems/FloatTextStyle';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createFloatBurstMergeSuite(): TestSuite {
    const suite = new TestSuite('FloatBurstMerge (連打合併 dmgtext-stack)');

    suite.test('常數：窗 150ms、最多 4 個', () => {
        assert.equals(150, FLOAT_BURST_WINDOW_MS);
        assert.equals(4, FLOAT_BURST_MAX_SHOWN);
    });

    suite.test('前 4 個各自顯示；第 5、6 個併入第 4 個並累加總和', () => {
        const m = new FloatBurstMerger<string>();
        const refs = ['a', 'b', 'c', 'd'];
        for (let i = 0; i < 4; i++) {
            const d = m.check('u1', 1000 + i * 10, 10);
            assert.isTrue(!d.merge);
            m.register('u1', 1000 + i * 10, 10, refs[i]);
        }
        const d5 = m.check('u1', 1050, 7);
        assert.isTrue(d5.merge);
        assert.equals('d', d5.target);
        assert.equals(17, d5.total);
        assert.equals(20, m.check('u1', 1060, 3).total);
    });

    suite.test('不同單位互不影響；超過視窗後重新開始', () => {
        const m = new FloatBurstMerger<string>();
        for (let i = 0; i < 4; i++) m.register('u1', 1000, 5, 'x' + i);
        assert.isTrue(!m.check('u2', 1000, 5).merge);
        assert.isTrue(!m.check('u1', 1000 + FLOAT_BURST_WINDOW_MS + 1, 5).merge, '視窗外視為新一波');
    });

    suite.test('只合併整數傷害字；狀態字不合併', () => {
        assert.equals(25, parseFloatBurstValue('25'));
        assert.equals(-8, parseFloatBurstValue('-8'));
        assert.equals(null, parseFloatBurstValue('閃避'));
        assert.equals(null, parseFloatBurstValue('+40 攻擊'));
        assert.equals(30, parseFloatBurstValue('+30'));
        assert.isTrue(isFloatBurstType('dmg_crit'));
        assert.isTrue(!isFloatBurstType('status'));
    });

    suite.test('接線：show 先判斷合併、不新增節點；與減少動態無關', () => {
        const src = read('assets/scripts/core/systems/FloatTextSystem.ts');
        const mergeAt = src.indexOf('this.burst.check(burstKey');
        const acquireAt = src.indexOf('const entry = this.acquireEntry(type, config);');
        assert.isTrue(mergeAt > 0 && acquireAt > mergeAt, '合併判斷在取節點之前');
        assert.isTrue(src.includes('this.burst.register(burstKey'));
        assert.isTrue(!/reduceMotion/i.test(src.slice(mergeAt, acquireAt)), '飄字合併判斷不依賴減少動態');
    });

    return suite;
}
