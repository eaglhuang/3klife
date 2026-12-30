/**
 * DojoBrowseModel — 看其他玩家道場的列表與摘要（只走 port，失敗略過）
 */
import { assert, TestSuite } from './TestRunner';
import { LocalFakeDojoSnapshotAdapter } from '../assets/scripts/core/api/dojo/DojoSnapshotPort';
import { DOJO_BROWSE_ENABLED, dojoCard, dojoSummary, listDojoRows } from '../assets/scripts/core/api/dojo/DojoBrowseModel';

const TABLE = {
    dojo_a: { dojoName: '甲道場', ownerName: '甲', pupilName: '甲弟子', reputation: 2480, generation: 4, visitsToday: 2, visitLimit: 3, level: 2, studentCount: 5 },
    dojo_b: { dojoName: '乙道場', ownerName: '乙', pupilName: '乙弟子', reputation: 2310, generation: 1, visitsToday: 3, visitLimit: 3, level: 4, studentCount: 0 },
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

    suite.test('摘要卡：欄位帶出；今日拜訪滿額時 canVisit 為 false', async () => {
        const port = new LocalFakeDojoSnapshotAdapter(TABLE, () => 1);
        const a = await dojoCard(port, 'dojo_a');
        assert.isTrue(a.ok);
        if (a.ok) {
            assert.equals('甲道場', a.card.dojoName);
            assert.equals('甲弟子', a.card.pupilName);
            assert.isTrue(a.card.canVisit);
        }
        const b = await dojoCard(port, 'dojo_b');
        assert.isTrue(b.ok);
        if (b.ok) assert.isFalse(b.card.canVisit);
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
