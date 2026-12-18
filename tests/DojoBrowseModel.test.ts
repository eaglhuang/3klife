/**
 * DojoBrowseModel — 看其他玩家道場的列表與摘要（只走 port，失敗略過）
 */
import { assert, TestSuite } from './TestRunner';
import { LocalFakeDojoSnapshotAdapter } from '../assets/scripts/core/api/dojo/DojoSnapshotPort';
import { DOJO_BROWSE_ENABLED, dojoSummary, listDojoRows } from '../assets/scripts/core/api/dojo/DojoBrowseModel';

const TABLE = {
    dojo_a: { ownerName: '甲', level: 2, studentCount: 5 },
    dojo_b: { ownerName: '乙', level: 4, studentCount: 0 },
};

export function createDojoBrowseModelSuite(): TestSuite {
    const suite = new TestSuite('DojoBrowseModel (看其他玩家道場)');

    suite.test('旗標預設關', () => {
        assert.isFalse(DOJO_BROWSE_ENABLED);
    });

    suite.test('列表：逐間讀取，查不到的略過，保留輸入順序', async () => {
        const port = new LocalFakeDojoSnapshotAdapter(TABLE, () => 1);
        const rows = await listDojoRows(port, ['dojo_b', 'missing', 'dojo_a']);
        assert.equals(2, rows.length);
        assert.equals('dojo_b', rows[0].dojoId);
        assert.equals('甲', rows[1].ownerName);
    });

    suite.test('摘要：查到回三行文字；查不到回 not-found', async () => {
        const port = new LocalFakeDojoSnapshotAdapter(TABLE, () => 1);
        const hit = await dojoSummary(port, 'dojo_a');
        assert.isTrue(hit.ok);
        if (hit.ok) {
            assert.equals(3, hit.lines.length);
            assert.equals('道場主：甲', hit.lines[0]);
        }
        const miss = await dojoSummary(port, 'nope');
        assert.isFalse(miss.ok);
        assert.equals('not-found', (miss as { reason: string }).reason);
    });

    return suite;
}
