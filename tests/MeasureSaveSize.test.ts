/**
 * 量存檔大小的小工具（PROG-2-12711；總PM 12/26 15:10 請 Duet 寫）
 *
 * 鎖住：每個頂層欄位的位元組（UTF-8）、由大到小排序、總和；lifeProfile＋lordDict 對 36KB 的用量
 * （36KB 只管這兩個，不是整份存檔）；伺服器分片（固定分片與名冊每人一片）對 256KB 的用量。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tool = require('../tools_node/measure-save-size.js') as {
    measureSave(save: Record<string, unknown>): {
        totalBytes: number;
        fields: Array<{ key: string; bytes: number }>;
        life: { bytes: number; limit: number };
        slices: Array<{ key: string; bytes: number; limit: number }>;
    };
};

export function createMeasureSaveSizeSuite(): TestSuite {
    const suite = new TestSuite('MeasureSaveSize');

    suite.test('頂層欄位由大到小，位元組照 UTF-8 算（中文一字 3 位元組）', () => {
        const r = tool.measureSave({ a: 'x', b: '三國三國', c: [1, 2, 3] });
        assert.equals('b,c,a', r.fields.map((f) => f.key).join(','));
        assert.equals(Buffer.byteLength(JSON.stringify('三國三國'), 'utf8'), r.fields[0].bytes);
        assert.equals(Buffer.byteLength(JSON.stringify({ a: 'x', b: '三國三國', c: [1, 2, 3] }), 'utf8'), r.totalBytes);
    });

    suite.test('36KB 只算 lifeProfile 加 lordDict', () => {
        const r = tool.measureSave({ lifeProfile: { x: 'ab' }, lordDict: 'cd', roster: ['big'.repeat(100)] });
        assert.equals(Buffer.byteLength(JSON.stringify({ x: 'ab' }), 'utf8') + Buffer.byteLength(JSON.stringify('cd'), 'utf8'), r.life.bytes);
        assert.equals(36 * 1024, r.life.limit);
    });

    suite.test('伺服器分片：固定分片照欄位合併、名冊每人一片，上限 256KB', () => {
        const r = tool.measureSave({ nurture: { a: 1 }, academy: { b: 2 }, roster: [{ id: 'g1' }, { id: 'g2' }] });
        const keys = r.slices.map((s) => s.key).sort().join(',');
        assert.equals('nurture,roster:g1,roster:g2', keys);
        assert.equals(256 * 1024, r.slices[0].limit);
    });

    return suite;
}
