/**
 * ExtremeTaskDrop.test.ts — 極限任務掉落表（ITM-07，PROG-2-1366）headless 測試
 *
 * 鎖住：黃金與糧草必掉固定量（各 1.5 倍一般勝利）、補元散 5%、不再掉舊的兩樣。
 *
 * Unity 對照：EditMode Test 用固定種子抽樣一萬次，統計各項比例是否符合權重表。
 */
import { assert, TestSuite } from './TestRunner';
import {
    EXTREME_TASK_GOLD,
    EXTREME_TASK_GRAIN,
    rollExtremeTaskDrop,
} from '../assets/scripts/core/systems/ExtremeTaskDrop';
import { ITEM_VITALITY_PILL } from '../assets/scripts/core/systems/PlayerInventory';

function seeded(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

export function createExtremeTaskDropSuite(): TestSuite {
    const suite = new TestSuite('ExtremeTaskDrop (極限任務掉落 ITM-07 PROG-2-1366)');

    const fixed = [{ kind: 'gold', amount: EXTREME_TASK_GOLD }, { kind: 'grain', amount: EXTREME_TASK_GRAIN }];

    suite.test('黃金 225、糧草 180 必掉（一般勝利 150／120 的 1.5 倍）', () => {
        assert.equals(225, EXTREME_TASK_GOLD);
        assert.equals(180, EXTREME_TASK_GRAIN);
        assert.equals(JSON.stringify(fixed), JSON.stringify(rollExtremeTaskDrop(() => 0.99)));
    });

    suite.test('補元散：抽到 5% 以內才多一筆', () => {
        assert.equals(3, rollExtremeTaskDrop(() => 0.0499).length);
        assert.equals(2, rollExtremeTaskDrop(() => 0.05).length);
    });

    suite.test('一萬次抽樣：補元散約 5%，不掉其他道具', () => {
        const random = seeded(20261027);
        let pills = 0;
        for (let i = 0; i < 10000; i++) {
            for (const drop of rollExtremeTaskDrop(random)) {
                if (drop.kind !== 'item') continue;
                assert.equals(ITEM_VITALITY_PILL, drop.itemId);
                pills++;
            }
        }
        assert.isTrue(Math.abs(pills / 100 - 5) <= 1.5, `${pills / 100}%`);
    });

    return suite;
}
