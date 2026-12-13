/**
 * FloatAnchorEvict.test.ts — 同錨點跳字超量時最舊字快速淡出（PROG-2-10643）
 *
 * 1. 純函式 floatAnchorEvictIndex：未達上限不擠；達上限取最舊（起始時間最小）的字。
 * 2. 資料：anchorSlotCap＝5（與錯開格數相同）、anchorEvictFadeSec＝0.1 秒，預設與 battle-juice.json 一致。
 * 3. 接線：FloatTextSystem.show 先做錨點超量淡出、再取節點；淡出走 fadeOutEvicted（計入 evicting 上限）。
 *
 * Unity 對照：EditMode 測試 DamagePopup 同一目標的生成上限與回收順序。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { DEFAULT_BATTLE_JUICE, floatAnchorEvictFadeSec, floatAnchorSlotCap } from '../assets/scripts/battle/shared/BattleJuice';
import { floatAnchorEvictIndex } from '../assets/scripts/core/systems/FloatTextStyle';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createFloatAnchorEvictSuite(): TestSuite {
    const suite = new TestSuite('FloatAnchorEvict (同錨點超量淡出 PROG-2-10643)');

    suite.test('未達上限不擠；達上限取起始時間最小的字', () => {
        assert.equals(-1, floatAnchorEvictIndex([100, 200, 300], 5));
        assert.equals(-1, floatAnchorEvictIndex([], 5));
        // 第 5 字出現時（4 字已在畫面上）仍不擠，上限達到才擠
        assert.equals(-1, floatAnchorEvictIndex([100, 200, 300, 400], 5));
        assert.equals(0, floatAnchorEvictIndex([100, 200, 300, 400, 500], 5));
        assert.equals(2, floatAnchorEvictIndex([500, 400, 100, 300, 200], 5), '順序不限，取最小時間');
    });

    suite.test('上限 ≤ 0 視為不限制', () => {
        assert.equals(-1, floatAnchorEvictIndex([1, 2, 3], 0));
    });

    suite.test('錯開格數與資料檔預設：上限 5 格、淡出 0.1 秒', () => {
        assert.equals(5, floatAnchorSlotCap(DEFAULT_BATTLE_JUICE));
        assert.equals(0.1, floatAnchorEvictFadeSec(DEFAULT_BATTLE_JUICE));
        const json = JSON.parse(read('assets/resources/data/battle-juice.json'));
        assert.equals(DEFAULT_BATTLE_JUICE.floatPop.anchorSlotCap, json.floatPop.anchorSlotCap);
        assert.equals(DEFAULT_BATTLE_JUICE.floatPop.anchorEvictFadeSec, json.floatPop.anchorEvictFadeSec);
    });

    suite.test('接線：show 先超量淡出再取節點；淡出計入 evicting 上限', () => {
        const src = read('assets/scripts/core/systems/FloatTextSystem.ts');
        const evictAt = src.indexOf('this.evictAnchorOverflow(anchor);');
        const acquireAt = src.indexOf('const entry = this.acquireEntry(type, config);');
        assert.isTrue(evictAt > 0 && acquireAt > evictAt, '超量淡出要在取節點之前');
        assert.isTrue(src.includes('this.stagger.place(anchor, nowMs'), '錯開用同一個錨點');
        assert.isTrue(src.includes('this.evicting++') && src.includes('private fadeOutEvicted('), 'LRU 與錨點淡出共用同一淡出路徑');
    });

    return suite;
}
