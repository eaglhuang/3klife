/**
 * DojoSnapshotPort — 非同步道場快照 port 與本機假資料 adapter
 */
import { assert, TestSuite } from './TestRunner';
import { LocalFakeDojoSnapshotAdapter } from '../assets/scripts/core/api/dojo/DojoSnapshotPort';

const TABLE = { dojo_a: { dojoName: '甲道場', ownerName: '甲', pupilName: '甲弟子', reputation: 2480, generation: 4, visitsToday: 2, visitLimit: 3, level: 2, studentCount: 5 } };

export function createDojoSnapshotPortSuite(): TestSuite {
    const suite = new TestSuite('DojoSnapshotPort (非同步道場快照 port)');

    suite.test('假資料 adapter：查到回 ok 與快照，欄位與時間戳正確', async () => {
        const adapter = new LocalFakeDojoSnapshotAdapter(TABLE, () => 1234);
        const result = await adapter.fetchSnapshot('dojo_a');
        assert.isTrue(result.ok);
        if (!result.ok) return;
        assert.equals('dojo_a', result.snapshot.dojoId);
        assert.equals(2, result.snapshot.level);
        assert.equals(5, result.snapshot.studentCount);
        assert.equals(1234, result.snapshot.capturedAtMs);
    });

    suite.test('找不到道場回 not-found，不丟例外；原型鏈上的名稱（如 constructor）也視為找不到', async () => {
        const adapter = new LocalFakeDojoSnapshotAdapter(TABLE);
        const miss = await adapter.fetchSnapshot('nope');
        assert.isFalse(miss.ok);
        const proto = await adapter.fetchSnapshot('constructor');
        assert.isFalse(proto.ok);
    });

    return suite;
}
