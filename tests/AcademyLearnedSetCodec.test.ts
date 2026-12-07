/**
 * AcademyLearnedSetCodec 單元測試：已學戰法集合（Set<string>）的存檔編解碼。
 * 重點：JSON.stringify(Set) 會變成 {} 丟資料，所以存檔必須走 encode／decode，且壞檔不拖垮讀取。
 */
import { assert, TestSuite } from './TestRunner';
import { decodeLearnedSet, encodeLearnedSet } from '../assets/scripts/core/systems/nurture/AcademyLearnedSetCodec';

export function createAcademyLearnedSetCodecSuite(): TestSuite {
    const suite = new TestSuite('AcademyLearnedSetCodec');

    /** 把集合轉成可直接比對的字串（先排序，再 JSON 化）。 */
    function keyOf(set: ReadonlySet<string>): string {
        return JSON.stringify(encodeLearnedSet(set));
    }

    suite.test('往返：encode 後 decode 得到相同集合', () => {
        const original = new Set<string>(['火攻', '連環計', '空城']);
        const restored = decodeLearnedSet(encodeLearnedSet(original));
        assert.equals(keyOf(original), keyOf(restored), '內容一致');
        assert.equals(original.size, restored.size, '數量一致');
    });

    suite.test('排序穩定：同樣內容不同插入順序，encode 結果相同且已排序', () => {
        const a = new Set<string>(['火攻', '連環計', '空城']);
        const b = new Set<string>(['空城', '火攻', '連環計']);
        assert.equals(keyOf(a), keyOf(b), '插入順序不影響輸出');
        assert.equals(JSON.stringify(['509', '火攻', '空城']), JSON.stringify(encodeLearnedSet(new Set<string>(['空城', '火攻', '509']))), '排序結果為字典序');
        assert.equals(JSON.stringify(['tactic-a', 'tactic-b']), JSON.stringify(encodeLearnedSet(new Set<string>(['tactic-b', 'tactic-a']))), '字面值斷言：encode 結果為 [tactic-a, tactic-b]');
    });

    suite.test('空集合：encode 得空陣列，decode 空陣列得空集合', () => {
        assert.lengthEquals(0, encodeLearnedSet(new Set<string>()), 'encode 空陣列');
        assert.equals(0, decodeLearnedSet([]).size, 'decode 空陣列得空集合');
    });

    suite.test('非陣列輸入：null、undefined、字串、數字、物件都回空集合，不丟錯', () => {
        const inputs: unknown[] = [null, undefined, 'abc', 42, {}, { 0: '火攻' }, true];
        for (let i = 0; i < inputs.length; i++) {
            assert.equals(0, decodeLearnedSet(inputs[i]).size, `非陣列輸入第 ${i} 種回空集合`);
        }
    });

    suite.test('陣列內壞項目：非字串與空字串略過，保留合法項目', () => {
        const restored = decodeLearnedSet(['火攻', 1, null, {}, '', '空城', undefined, false]);
        assert.equals(2, restored.size, '只剩 2 個合法項目');
        assert.isTrue(restored.has('火攻'), '保留火攻');
        assert.isTrue(restored.has('空城'), '保留空城');
    });

    suite.test('重複：重複項目合併為一筆', () => {
        const restored = decodeLearnedSet(['火攻', '火攻', '空城', '火攻']);
        assert.equals(2, restored.size, '重複合併後 2 筆');
        assert.equals(JSON.stringify(['火攻', '空城']), keyOf(restored), '內容正確');
    });

    suite.test('JSON 往返：stringify 後 parse 再 decode，結果與原集合一致', () => {
        const original = new Set<string>(['連環計', '火攻', '空城']);
        const saved = JSON.stringify({ learned: encodeLearnedSet(original) });
        const loaded = JSON.parse(saved) as { learned: unknown };
        assert.equals(keyOf(original), keyOf(decodeLearnedSet(loaded.learned)), 'JSON 往返後內容一致');
    });

    return suite;
}
