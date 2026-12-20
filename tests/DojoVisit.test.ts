/**
 * 拜訪道場最小版：假資料 adapter 的今日次數、上限、旗標預設與 port 判斷。
 */
import { assert, TestSuite } from './TestRunner';
import { LocalFakeDojoSnapshotAdapter, isDojoVisitPort, normalizeDojoVisitCounts } from '../assets/scripts/core/api/dojo/DojoSnapshotPort';
import { DOJO_VISIT_ENABLED } from '../assets/scripts/core/api/dojo/DojoBrowseModel';

const TABLE = { dojo_a: { dojoName: '甲道場', ownerName: '甲', pupilName: '甲弟子', reputation: 2480, generation: 4, visitsToday: 2, visitLimit: 3, level: 2, studentCount: 5 } };

export function createDojoVisitSuite(): TestSuite {
    const suite = new TestSuite('DojoVisit (拜訪道場最小版)');

    suite.test('拜訪旗標預設關', () => {
        assert.isFalse(DOJO_VISIT_ENABLED);
    });

    suite.test('拜訪一次：次數 2 → 3，快照同步反映', async () => {
        const adapter = new LocalFakeDojoSnapshotAdapter(TABLE);
        const res = await adapter.visitDojo('dojo_a');
        assert.isTrue(res.ok);
        if (!res.ok) return;
        assert.equals(3, res.visitsToday);
        assert.equals(3, res.visitLimit);
        const snap = await adapter.fetchSnapshot('dojo_a');
        assert.isTrue(snap.ok);
        if (snap.ok) assert.equals(3, snap.snapshot.visitsToday);
    });

    suite.test('次數用完後再拜訪回 limit-reached，次數不再增加', async () => {
        const adapter = new LocalFakeDojoSnapshotAdapter(TABLE);
        await adapter.visitDojo('dojo_a');
        const over = await adapter.visitDojo('dojo_a');
        assert.isFalse(over.ok);
        if (!over.ok) assert.equals('limit-reached', over.reason);
        const snap = await adapter.fetchSnapshot('dojo_a');
        if (snap.ok) assert.equals(3, snap.snapshot.visitsToday);
    });

    suite.test('不存在的道場拜訪回 not-found，不丟例外', async () => {
        const adapter = new LocalFakeDojoSnapshotAdapter(TABLE);
        const res = await adapter.visitDojo('nope');
        assert.isFalse(res.ok);
        if (!res.ok) assert.equals('not-found', res.reason);
    });

    suite.test('次數只存在 adapter 記憶體：新的 adapter 回到假資料初值', async () => {
        const first = new LocalFakeDojoSnapshotAdapter(TABLE);
        await first.visitDojo('dojo_a');
        const second = new LocalFakeDojoSnapshotAdapter(TABLE);
        const snap = await second.fetchSnapshot('dojo_a');
        if (snap.ok) assert.equals(2, snap.snapshot.visitsToday);
    });

    suite.test('isDojoVisitPort：有 visitDojo 才算；只讀的 port 不算', () => {
        assert.isTrue(isDojoVisitPort(new LocalFakeDojoSnapshotAdapter(TABLE)));
        assert.isFalse(isDojoVisitPort({ fetchSnapshot: async () => ({ ok: false, reason: 'unavailable' }) }));
        assert.isFalse(isDojoVisitPort(null));
    });

    suite.test('有接存檔：拜訪寫入 store，新 adapter 讀回已拜訪次數', async () => {
        const saved: Record<string, number> = { dojo_a: 2 };
        const store = { read: () => ({ ...saved }), write: (id: string, n: number) => { saved[id] = n; } };
        const first = new LocalFakeDojoSnapshotAdapter(TABLE, undefined, store);
        const res = await first.visitDojo('dojo_a');
        assert.isTrue(res.ok);
        assert.equals(3, saved.dojo_a);
        const second = new LocalFakeDojoSnapshotAdapter(TABLE, undefined, store);
        const snap = await second.fetchSnapshot('dojo_a');
        assert.isTrue(snap.ok);
        if (snap.ok) assert.equals(3, snap.snapshot.visitsToday);
    });

    suite.test('存檔次數只收非負整數，壞資料丟掉', () => {
        assert.equals(2, normalizeDojoVisitCounts({ a: 2 }).a);
        assert.isFalse('b' in normalizeDojoVisitCounts({ b: -1 }));
        assert.isFalse('c' in normalizeDojoVisitCounts({ c: 1.5 }));
        assert.isFalse('d' in normalizeDojoVisitCounts({ d: '1' }));
        assert.equals(0, Object.keys(normalizeDojoVisitCounts(undefined)).length);
        assert.equals(0, Object.keys(normalizeDojoVisitCounts([1, 2])).length);
    });

    suite.test('拜訪次數帶季戳記：讀取只回本季，記錄時跨季先清（GameSession 原始碼守門）', () => {
        const fs = require('fs');
        const path = require('path');
        const src: string = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/core/managers/GameSession.ts'), 'utf8');
        assert.isTrue(src.includes('if (this._dojoVisitSeason !== this._clock.state.totalSeasonsElapsed) return {};'));
        assert.isTrue(src.includes('const base = this._dojoVisitSeason === season ? this._dojoVisits : {};'));
        assert.isTrue(src.includes('dojoVisitsSeason: this._dojoVisitSeason'));
    });

    return suite;
}
