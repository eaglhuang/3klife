import * as fs from 'fs';
import { TestSuite, assert } from './TestRunner';
import { OutingTabGuard, type TabLockManager } from '../assets/scripts/core/outing/OutingTabLock';
import { peekInflight, saveInflight, type InflightStore } from '../assets/scripts/core/outing/OutingInflight';

/** 兩個分頁共用的鎖管理器（只做本測試需要的部分） */
function sharedLocks(): TabLockManager {
    const held = new Set<string>();
    return {
        request: (name, callback) => { held.add(name); return callback().then(() => { held.delete(name); }); },
        query: async () => ({ held: [...held].map((name) => ({ name })) }),
    };
}

function sharedStore(): InflightStore {
    const map = new Map<string, string>();
    return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); }, removeItem: (k) => { map.delete(k); } };
}

export function createOutingTabLockSuite(): TestSuite {
    const suite = new TestSuite('OutingTabLock 出巡中開第二個分頁');

    suite.test('重現：A 出巡中，B 讀得到 A 的進行中快照（舊流程會直接結算它）', () => {
        const store = sharedStore();
        saveInflight(store, { season: 2, runId: 'r', stages: 3, wins: 1, rewardMult: 1 });
        assert.equals('r', peekInflight(store)?.runId);
    });

    suite.test('A 持鎖時 B 知道要停手；A 自己不會被自己擋', async () => {
        const locks = sharedLocks();
        const a = new OutingTabGuard(() => locks);
        const b = new OutingTabGuard(() => locks);
        a.hold();
        a.hold();
        assert.equals(true, await b.heldElsewhere());
        assert.equals(false, await a.heldElsewhere());
        a.release();
        await new Promise((r) => setTimeout(r, 0));
        assert.equals(false, await b.heldElsewhere());
    });

    suite.test('沒有 Web Locks：照舊（不擋）', async () => {
        const g = new OutingTabGuard(() => null);
        g.hold();
        assert.equals(false, await g.heldElsewhere());
    });

    suite.test('大廳在讀檔之前就檢查', () => {
        const src = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        const check = src.indexOf('outingTabGuard.heldElsewhere()');
        assert.isTrue(check > 0 && check < src.indexOf('await this._loadPlayerSave()'));
    });

    return suite;
}
