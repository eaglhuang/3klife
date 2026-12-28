/** SaveSlotPair — 本機雙份輪流寫＋檢查碼 */
import { assert, TestSuite } from './TestRunner';
import { makeSlot, pickSlot, planSlotWrite, type SaveSlots } from '../assets/scripts/core/storage/SaveSlotPair';

const write = (s: SaveSlots, payload: string): SaveSlots => {
    const w = planSlotWrite(s, payload);
    return { ...s, [w.slot]: w.record };
};
const show = (s: SaveSlots) => { const p = pickSlot(s); return `${p.state}/${p.slot}/${p.record?.payload ?? null}`; };

export function createSaveSlotPairSuite(): TestSuite {
    const suite = new TestSuite('SaveSlotPair (雙份輪流)');

    suite.test('輪流寫，讀最新的好檔', () => {
        const one = write({ a: null, b: null }, 'v1');
        const two = write(one, 'v2');
        const three = write(two, 'v3');
        assert.equals('ok/a/v1', show(one));
        assert.equals('ok/b/v2', show(two));
        assert.equals('ok/a/v3', show(three));
        assert.equals('v2', three.b && (three.b as { payload: string }).payload);
    });
    suite.test('寫一半判壞，用另一份；下一次寫壞的那格', () => {
        const good = write(write({ a: null, b: null }, '{"v":1}'), '{"v":2}');
        const full = makeSlot(3, '{"v":3}');
        const halves: unknown[] = [
            { ...full, payload: full.payload.slice(0, 3) },
            { gen: 3, payload: full.payload },
            { gen: 3 },
            JSON.stringify(full).slice(0, 10),
            { ...full, gen: 99 },
        ];
        for (const half of halves) {
            const broken = { ...good, a: half };
            assert.equals('ok/b/{"v":2}', show(broken), JSON.stringify(half));
            assert.equals('a', planSlotWrite(broken, 'next').slot);
        }
    });
    suite.test('兩份都壞與全新不同：壞掉不可當新玩家', () => {
        assert.equals('empty/null/null', show({ a: null, b: undefined }));
        assert.equals('both-bad/null/null', show({ a: 'x', b: null }));
    });
    return suite;
}
