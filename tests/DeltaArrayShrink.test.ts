/**
 * DeltaArrayShrink — 陣列縮短時，DeltaPatchBuilder 產生的 patch 必須能被伺服器與客戶端依序套用成原樣
 * （remove 若由小到大送，前一筆 splice 後索引位移：縮短 2 格靜默套錯、3 格以上丟 Invalid array index）
 */
import { TestSuite, assert } from './TestRunner';
import { DeltaPatchBuilder } from '../assets/scripts/core/services/DeltaPatchBuilder';
import { applyJsonPatches } from '../server/src/sync';

export function createDeltaArrayShrinkSuite(): TestSuite {
    const suite = new TestSuite('DeltaArrayShrink (陣列縮短的 delta 套用)');
    const appliers = {
        server: applyJsonPatches,
        apply: (b: unknown, p: any) => DeltaPatchBuilder.apply(b, p),
        applyStrict: (b: unknown, p: any) => DeltaPatchBuilder.applyStrict(b, p),
    };

    for (const [name, run] of Object.entries(appliers)) {
        suite.test(`${name}：任意長度縮短（含清空、巢狀、前段同時改值）結果等於目前存檔`, () => {
            for (let from = 0; from <= 6; from++) {
                for (let to = 0; to <= from; to++) {
                    const list = Array.from({ length: from }, (_, i) => `v${i}`);
                    const base = { list, nested: [{ items: list }] };
                    const next = list.slice(from - to); // 從前面刪：前段 replace＋尾端 remove
                    const current = { list: next, nested: [{ items: next }] };
                    const result = run(base, DeltaPatchBuilder.build(base, current) as any);
                    assert.equals(JSON.stringify(current), JSON.stringify(result), `${from} -> ${to}`);
                }
            }
        });
    }

    return suite;
}
