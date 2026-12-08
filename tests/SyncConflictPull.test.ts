/**
 * SyncConflictPull — 存檔同步 409 衝突後的恢復路徑（PROG-2-11231）
 *
 * 驗證重點：
 *   1. applyJsonPatches（伺服器套用 patch）：add／remove／replace、陣列索引、深層路徑不存在、不修改原物件（原本零測試）
 *   2. DeltaPatchBuilder.applyStrict（客戶端重套 patch）：路徑對不上就丟錯
 *   3. validateSyncPatchValues：delta 值的型別、禁用鍵、必填欄位檢查
 *   4. POST /sync/pull：驗證身分、回最新快照與錨點、不改動伺服器資料
 *   5. 端到端：衝突→拉取→重套成功；重套失敗保留伺服器版本；白名單外的 delta 被拒；拉取失敗不動本機狀態
 */
import { TestSuite, assert } from './TestRunner';
import { SyncManager, EVENT_SAVE_CONFLICT_RESOLVED, SaveSyncOutcome } from '../assets/scripts/core/systems/SyncManager';
import { NetworkService } from '../assets/scripts/core/systems/NetworkService';
import { EventSystem } from '../assets/scripts/core/systems/EventSystem';
import { DeltaPatchBuilder } from '../assets/scripts/core/services/DeltaPatchBuilder';
import { applyJsonPatches, createDefaultPlayerStore, createSyncApp, PlayerStore } from '../server/src/sync';
import { SYNC_PATCH_ROOT_KEYS, SYNC_ROOT_KEY_KINDS, validateSyncPatchValues } from '../server/schema/sync06-patch-whitelist';
import type { SyncJsonPatch } from '../shared/protocols';
import { sys } from 'cc';

// 其他 suite 會把 globalThis.fetch 換成 mock；在 module 載入時先記住真實 fetch
const realFetch: typeof fetch | undefined = (globalThis as any).fetch;

const OTHER_DEVICE_ANCHOR = 'ANCHOR_FROM_OTHER_DEVICE';

function throwsMessage(fn: () => unknown): string | null {
    try {
        fn();
        return null;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

export function createSyncConflictPullSuite(): TestSuite {
    const suite = new TestSuite('SyncConflictPull (409 衝突後拉取最新存檔 PROG-2-11231)');

    // ---------- 1. applyJsonPatches ----------

    suite.test('applyJsonPatches：add／replace／remove 一般物件欄位，且不修改傳入的原物件', () => {
        const base = { discoveryLevel: 1, inventory: { sword: 1 } };
        const next = applyJsonPatches(base, [
            { op: 'replace', path: '/discoveryLevel', value: 2 },
            { op: 'add', path: '/inventory/shield', value: 3 },
            { op: 'remove', path: '/inventory/sword' },
        ]);
        assert.equals('{"discoveryLevel":2,"inventory":{"shield":3}}', JSON.stringify(next));
        assert.equals('{"discoveryLevel":1,"inventory":{"sword":1}}', JSON.stringify(base), '原物件不得被改動');
    });

    suite.test('applyJsonPatches：陣列 add（中間、尾端 "-"）、replace、remove 與 ~1／~0 跳脫', () => {
        const next = applyJsonPatches({ deck: ['a', 'b'], hall: { 'x/y': 1, 'p~q': 2 } }, [
            { op: 'add', path: '/deck/1', value: 'mid' },
            { op: 'add', path: '/deck/-', value: 'tail' },
            { op: 'replace', path: '/deck/0', value: 'A' },
            { op: 'remove', path: '/deck/2' },
            { op: 'replace', path: '/hall/x~1y', value: 10 },
            { op: 'remove', path: '/hall/p~0q' },
        ]) as { deck: string[]; hall: Record<string, number> };
        assert.equals('A,mid,tail', next.deck.join(','));
        assert.equals('{"x/y":10}', JSON.stringify(next.hall));
    });

    suite.test('applyJsonPatches：陣列索引越界、非整數索引丟錯', () => {
        assert.isTrue(throwsMessage(() => applyJsonPatches({ deck: ['a'] }, [{ op: 'add', path: '/deck/5', value: 'x' }])) !== null, 'add 超過 length 應丟錯');
        assert.isTrue(throwsMessage(() => applyJsonPatches({ deck: ['a'] }, [{ op: 'add', path: '/deck/-1', value: 'x' }])) !== null, '負索引應丟錯');
        assert.isTrue(throwsMessage(() => applyJsonPatches({ deck: ['a'] }, [{ op: 'add', path: '/deck/abc', value: 'x' }])) !== null, '非數字索引應丟錯');
        assert.isTrue(throwsMessage(() => applyJsonPatches({ deck: ['a'] }, [{ op: 'add', path: '/deck/1', value: 'ok' }])) === null, 'add 到 length 位置是合法的尾端新增');
    });

    suite.test('applyJsonPatches：深層路徑不存在、父節點不是容器丟錯', () => {
        assert.isTrue(throwsMessage(() => applyJsonPatches({ a: {} }, [{ op: 'replace', path: '/a/b/c', value: 1 }])) !== null, '中間層不存在');
        assert.isTrue(throwsMessage(() => applyJsonPatches({ a: 5 }, [{ op: 'replace', path: '/a/b', value: 1 }])) !== null, '父節點是數字');
        assert.isTrue(throwsMessage(() => applyJsonPatches({ a: null }, [{ op: 'replace', path: '/a/b', value: 1 }])) !== null, '父節點是 null');
        assert.isTrue(throwsMessage(() => applyJsonPatches({}, [{ op: 'replace', path: 'noSlash', value: 1 }])) !== null, '不是 JSON Pointer');
    });

    suite.test('applyJsonPatches：不支援的 op 丟錯；空路徑整份取代；base 為 undefined 視為空物件', () => {
        const move = { op: 'move', path: '/a', from: '/b' } as unknown as SyncJsonPatch;
        assert.isTrue(throwsMessage(() => applyJsonPatches({ a: 1, b: 2 }, [move])) !== null);
        assert.equals('{"z":1}', JSON.stringify(applyJsonPatches({ a: 1 }, [{ op: 'replace', path: '', value: { z: 1 } }])));
        assert.equals('{}', JSON.stringify(applyJsonPatches({ a: 1 }, [{ op: 'remove', path: '' }])));
        assert.equals('{"k":1}', JSON.stringify(applyJsonPatches(undefined, [{ op: 'add', path: '/k', value: 1 }])));
    });

    suite.test('applyJsonPatches：patch 序列中間一筆失敗整批丟錯，呼叫端的原物件不受影響', () => {
        const base = { a: 1 };
        const message = throwsMessage(() => applyJsonPatches(base, [
            { op: 'replace', path: '/a', value: 2 },
            { op: 'replace', path: '/missing/deep', value: 3 },
        ]));
        assert.isTrue(message !== null);
        assert.equals('{"a":1}', JSON.stringify(base));
    });

    // ---------- 2. DeltaPatchBuilder.applyStrict ----------

    suite.test('applyStrict：合法 patch 套用結果正確，且不改原物件', () => {
        const base = { roster: [{ id: 'G1', age: 16 }], deck: ['a'] };
        const patches = [
            { op: 'replace', path: '/roster/0/age', value: 17 },
            { op: 'add', path: '/deck/-', value: 'b' },
        ] as SyncJsonPatch[];
        const strict = DeltaPatchBuilder.applyStrict(base, patches);
        assert.equals('{"roster":[{"id":"G1","age":17}],"deck":["a","b"]}', JSON.stringify(strict));
        assert.equals(16, base.roster[0].age);
    });

    suite.test('applyStrict：路徑對不上、索引越界、目標不存在、禁用段、不支援 op 都丟錯', () => {
        const base = { roster: [{ id: 'G1' }], hall: { a: 1 } };
        const bad: SyncJsonPatch[][] = [
            [{ op: 'replace', path: '/roster/3/age', value: 1 }],
            [{ op: 'replace', path: '/roster/1', value: {} }],
            [{ op: 'remove', path: '/roster/1' }],
            [{ op: 'add', path: '/roster/2', value: {} }],
            [{ op: 'replace', path: '/hall/b', value: 1 }],
            [{ op: 'remove', path: '/hall/b' }],
            [{ op: 'replace', path: '/nothing/x', value: 1 }],
            [{ op: 'replace', path: '/hall/__proto__/x', value: 1 }],
            [{ op: 'replace', path: '/', value: {} }],
            [{ op: 'replace', path: 'hall', value: {} }],
            [{ op: 'move', path: '/hall', from: '/roster' }],
        ];
        for (const patches of bad) {
            assert.isTrue(throwsMessage(() => DeltaPatchBuilder.applyStrict(base, patches)) !== null, `應丟錯：${JSON.stringify(patches)}`);
        }
        assert.equals('{"roster":[{"id":"G1"}],"hall":{"a":1}}', JSON.stringify(base), '原物件不受影響');
    });

    // ---------- 3. validateSyncPatchValues ----------

    suite.test('delta 值驗證：型別表與白名單頂層欄位一一對應', () => {
        assert.equals([...SYNC_PATCH_ROOT_KEYS].sort().join(','), Object.keys(SYNC_ROOT_KEY_KINDS).sort().join(','), '型別表欄位需與白名單相同');
    });

    suite.test('delta 值驗證：頂層欄位型別正確通過', () => {
        const ok = validateSyncPatchValues([
            { op: 'replace', path: '/discoveryLevel', value: 3 },
            { op: 'replace', path: '/savedAt', value: '2026-12-08T00:00:00Z' },
            { op: 'replace', path: '/autoGovernance', value: true },
            { op: 'replace', path: '/deck', value: ['a', 'b'] },
            { op: 'replace', path: '/hallAssignments', value: { x: 'y' } },
            { op: 'add', path: '/deck/-', value: 'c' },
            { op: 'replace', path: '/roster/0/str', value: 90 },
            { op: 'replace', path: '/leadGeneralId', value: null },
            { op: 'remove', path: '/leadGeneralId' },
        ]);
        assert.isTrue(ok === null, String(ok));
    });

    suite.test('delta 值驗證：頂層欄位型別不符被拒', () => {
        const cases: Array<[SyncJsonPatch, string]> = [
            [{ op: 'replace', path: '/discoveryLevel', value: '3' }, '數字欄位給字串'],
            [{ op: 'replace', path: '/deck', value: { a: 1 } }, '陣列欄位給物件'],
            [{ op: 'replace', path: '/hallAssignments', value: ['x'] }, '物件欄位給陣列'],
            [{ op: 'replace', path: '/autoGovernance', value: 1 }, '布林欄位給數字'],
            [{ op: 'replace', path: '/savedAt', value: 20261208 }, '字串欄位給數字'],
            [{ op: 'replace', path: '/roster', value: 'oops' }, '陣列欄位給字串'],
        ];
        for (const [patch, label] of cases) {
            assert.isTrue(validateSyncPatchValues([patch]) !== null, `${label} 應被拒`);
        }
    });

    suite.test('delta 值驗證：必填欄位不可清成 null；缺 value、非 JSON 值被拒', () => {
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/roster', value: null }]) !== null, '必填 roster 不可為 null');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/discoveryLevel', value: null }]) !== null);
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/discoveryLevel' }]) !== null, 'replace 缺 value');
        assert.isTrue(validateSyncPatchValues([{ op: 'add', path: '/deck/-' }]) !== null, 'add 缺 value');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/discoveryLevel', value: Number.NaN }]) !== null, 'NaN');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/roster/0/f', value: () => 1 }]) !== null, '函式');
    });

    suite.test('delta 值驗證：值內含原型污染鍵、過深巢狀被拒；寫進非容器欄位或壞陣列索引被拒', () => {
        const polluted = JSON.parse('{"__proto__":{"admin":true}}');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/hallAssignments', value: polluted }]) !== null, '頂層值內含 __proto__');
        assert.isTrue(validateSyncPatchValues([{ op: 'add', path: '/roster/-', value: { deep: polluted } }]) !== null, '深層值內含 __proto__');
        let deep: unknown = 1;
        for (let i = 0; i < 40; i++) deep = { n: deep };
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/hallAssignments', value: deep }]) !== null, '巢狀過深');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/discoveryLevel/x', value: 1 }]) !== null, '數字欄位內部不可寫入');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/deck/abc', value: 'x' }]) !== null, '陣列欄位的下一段需是索引');
        assert.isTrue(validateSyncPatchValues([{ op: 'replace', path: '/secretKey', value: 1 }]) !== null, '白名單外');
    });

    // ---------- 4／5. 端到端 ----------

    let server: { close(cb?: () => void): void } | null = null;
    let store: PlayerStore = createDefaultPlayerStore();
    let sync: SyncManager;
    let net: NetworkService;
    let events: EventSystem;
    let serverUrl = '';
    let resolved: SaveSyncOutcome[] = [];

    const player = () => store.PLAYER_TEST_01;
    const pending = () => (sync as any).actionRecords as Array<{ Payload: unknown }>;
    const setOnline = (online: boolean) => { (net as any)._isOnline = online; };
    const rawPost = async (path: string, body: Record<string, unknown>) => {
        const res = await realFetch!(`${serverUrl}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ playerId: 'PLAYER_TEST_01', deviceId: 'd', clientTimestamp: Date.now(), ...body }),
        });
        return { status: res.status, json: await res.json() as Record<string, any> };
    };

    /** 重建伺服器與客戶端：伺服器快照由另一台裝置推進到 serverSnapshot，錨點為 OTHER_DEVICE_ANCHOR。 */
    const startRig = async (serverSnapshot: object) => {
        assert.isDefined(realFetch, 'Node 需內建 fetch（Node 18+）');
        store = createDefaultPlayerStore();
        player().Save_Snapshot = serverSnapshot;
        const app = createSyncApp(store, { log: () => undefined });
        const port = await new Promise<number>((resolve) => {
            const listener = app.listen(0, '127.0.0.1', () => resolve((listener.address() as any).port));
            server = listener;
        });
        serverUrl = `http://127.0.0.1:${port}`;
        (globalThis as any).fetch = realFetch;
        (sys as any).getNetworkType = () => sys.NetworkType.LAN;
        sys.localStorage.clear();
        events = new EventSystem();
        net = new NetworkService();
        sync = new SyncManager();
        net.setup(events);
        sync.setServerUrl(serverUrl);
        sync.setup(events, net);
        await sync.whenHydrated();
        resolved = [];
        events.on(EVENT_SAVE_CONFLICT_RESOLVED, (outcome: SaveSyncOutcome) => { resolved.push(outcome); });
        player().Last_Sync_Hash = OTHER_DEVICE_ANCHOR; // 另一台裝置先同步過：客戶端的錨點因此落後
    };
    const stopRig = async () => {
        if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
        server = null;
        await sync.flushLocalState();
    };

    suite.test('POST /sync/pull：驗證身分；回最新快照與錨點；不改存檔、不輪換金鑰、不移動錨點', async () => {
        await startRig({ discoveryLevel: 5, deck: ['A'] });
        try {
            assert.equals(404, (await rawPost('/sync/pull', { playerId: 'NOBODY', sessionToken: 'x' })).status, '玩家不存在');
            assert.equals(403, (await rawPost('/sync/pull', { sessionToken: 'wrong' })).status, '金鑰錯誤');

            const secretBefore = player().Session_Secret;
            const snapshotBefore = JSON.stringify(player().Save_Snapshot);
            const res = await rawPost('/sync/pull', { sessionToken: secretBefore });
            assert.equals(200, res.status);
            assert.isTrue(res.json.success === true);
            assert.equals(OTHER_DEVICE_ANCHOR, res.json.anchorHash);
            assert.equals(snapshotBefore, JSON.stringify(res.json.snapshot));
            assert.equals(secretBefore, player().Session_Secret, '拉取不得輪換金鑰');
            assert.equals(OTHER_DEVICE_ANCHOR, player().Last_Sync_Hash, '拉取不得移動錨點');
            assert.equals(snapshotBefore, JSON.stringify(player().Save_Snapshot), '拉取不得改動存檔');
        } finally {
            await stopRig();
        }
    });

    suite.test('衝突→拉取→重套成功：伺服器為準，本機未送出的 delta 與行動紀錄一起送出', async () => {
        await startRig({ discoveryLevel: 5, roster: [{ id: 'G001', age: 16 }], deck: ['A'] });
        try {
            setOnline(false);
            sync.pushAction('BATTLE_WIN', { Gold: 15 });
            setOnline(true);

            const base = { discoveryLevel: 1, roster: [{ id: 'G001', age: 16 }] };
            const current = { discoveryLevel: 1, roster: [{ id: 'G001', age: 17 }] };
            const outcome = await sync.syncDelta(base, current);

            assert.equals('merged', outcome.status);
            const expected = '{"discoveryLevel":5,"roster":[{"id":"G001","age":17}],"deck":["A"]}';
            assert.equals(expected, JSON.stringify((outcome as { snapshot: object }).snapshot), '合併結果＝伺服器版＋本機的 age 變更');
            assert.equals(expected, JSON.stringify(player().Save_Snapshot), '伺服器存檔應是合併結果（他裝置的 discoveryLevel／deck 沒被蓋掉）');
            assert.equals(1015, player().Assets.Gold, '夾帶的行動紀錄應被重演');
            assert.lengthEquals(0, pending(), '已送出的行動紀錄應清空');
            assert.notEquals(OTHER_DEVICE_ANCHOR, player().Last_Sync_Hash, '送出後錨點前進');
            assert.equals(player().Last_Sync_Hash, sync.getAnchorHash(), '客戶端錨點與伺服器一致');
            assert.lengthEquals(1, resolved, '應發出一次衝突已解決事件');
            assert.equals('merged', resolved[0].status);
        } finally {
            await stopRig();
        }
    });

    suite.test('衝突→拉取→重套失敗：保留伺服器版本、不覆蓋伺服器存檔，錨點改採伺服器的並記錄', async () => {
        await startRig({ discoveryLevel: 5, roster: [{ id: 'G001', age: 16 }] });
        try {
            const before = JSON.stringify(player().Save_Snapshot);
            // 本機改的是第 2 位武將，伺服器版只有 1 位：路徑對不上
            const base = { roster: [{ id: 'G001', age: 16 }, { id: 'G002', age: 1 }] };
            const current = { roster: [{ id: 'G001', age: 16 }, { id: 'G002', age: 2 }] };
            const outcome = await sync.syncDelta(base, current);

            assert.equals('server-wins', outcome.status);
            const wins = outcome as { snapshot: object; reason: string };
            assert.equals(before, JSON.stringify(wins.snapshot), '回傳的是伺服器存檔，呼叫端據此取代記憶體存檔');
            assert.isTrue(wins.reason.indexOf('reapply failed') >= 0, `原因應記錄重套失敗：${wins.reason}`);
            assert.equals(before, JSON.stringify(player().Save_Snapshot), '伺服器存檔不得被改動');
            assert.equals(OTHER_DEVICE_ANCHOR, player().Last_Sync_Hash, '伺服器錨點不應前進');
            assert.equals(OTHER_DEVICE_ANCHOR, sync.getAnchorHash(), '客戶端改採伺服器錨點，之後可以續傳');
            assert.lengthEquals(1, resolved, '應發出事件通知呼叫端');
            assert.equals('server-wins', resolved[0].status);
        } finally {
            await stopRig();
        }
    });

    suite.test('白名單外的 delta 被拒：直接送回 400；衝突後重套被伺服器拒絕則保留伺服器版本', async () => {
        await startRig({ discoveryLevel: 5 });
        try {
            player().Last_Sync_Hash = sync.getAnchorHash(); // 先不衝突，驗證直接送的情況
            const before = JSON.stringify(player().Save_Snapshot);
            const sessionToken = player().Session_Secret;
            const baseHash = player().Last_Sync_Hash;
            const post = async (patches: unknown[]) => (await rawPost('/sync/delta', { sessionToken, baseHash, actionRecords: [], patches })).status;

            assert.equals(400, await post([{ op: 'add', path: '/evilField', value: 1 }]), '白名單外的欄位');
            assert.equals(400, await post([{ op: 'replace', path: '/discoveryLevel', value: 'max' }]), '數字欄位給字串');
            assert.equals(400, await post([{ op: 'replace', path: '/hallAssignments', value: JSON.parse('{"__proto__":{"x":1}}') }]), '值內含原型污染鍵');
            assert.equals(before, JSON.stringify(player().Save_Snapshot), '被拒絕的 delta 不得改動存檔');
            assert.equals(baseHash, player().Last_Sync_Hash, '被拒絕的 delta 不得移動錨點');

            // 衝突情境：本機把 evilField 加進存檔，重套在本機成功，但再送出時被伺服器白名單擋下
            player().Last_Sync_Hash = OTHER_DEVICE_ANCHOR;
            const outcome = await sync.syncDelta({ discoveryLevel: 5 }, { discoveryLevel: 5, evilField: 1 });
            assert.equals('server-wins', outcome.status);
            assert.isTrue((outcome as { reason: string }).reason.indexOf('HTTP 400') >= 0, '原因應記錄伺服器回 400');
            assert.equals(before, JSON.stringify(player().Save_Snapshot), '伺服器存檔仍是原本的');
            assert.equals(OTHER_DEVICE_ANCHOR, sync.getAnchorHash());
        } finally {
            await stopRig();
        }
    });

    suite.test('衝突但拉取失敗：回 failed，本機錨點與待送行動紀錄不變，不發事件', async () => {
        await startRig({ discoveryLevel: 5 });
        try {
            setOnline(false);
            sync.pushAction('BATTLE_WIN', { Gold: 1 });
            setOnline(true);
            const anchorBefore = sync.getAnchorHash();
            (globalThis as any).fetch = async (url: string) => {
                const status = String(url).endsWith('/sync/delta') ? 409 : 500;
                return { ok: false, status, json: async () => ({ success: false, serverTime: Date.now() }) };
            };
            const outcome = await sync.syncDelta({ discoveryLevel: 1 }, { discoveryLevel: 2 });
            (globalThis as any).fetch = realFetch;

            assert.equals('failed', outcome.status);
            assert.equals(anchorBefore, sync.getAnchorHash(), '拉取失敗時不得改動本機錨點');
            assert.lengthEquals(1, pending(), '待送行動紀錄保留');
            assert.lengthEquals(0, resolved, '沒有解決就不發事件');
        } finally {
            (globalThis as any).fetch = realFetch;
            await stopRig();
        }
    });

    suite.test('全量同步 409：不覆蓋伺服器，改拉取最新存檔並回 server-wins', async () => {
        await startRig({ discoveryLevel: 5, deck: ['A'] });
        try {
            const before = JSON.stringify(player().Save_Snapshot);
            const outcome = await sync.syncFull({ discoveryLevel: 1 });
            assert.equals('server-wins', outcome.status);
            assert.equals(before, JSON.stringify((outcome as { snapshot: object }).snapshot));
            assert.equals(before, JSON.stringify(player().Save_Snapshot), '伺服器存檔不得被改動');
            assert.equals(OTHER_DEVICE_ANCHOR, sync.getAnchorHash(), '客戶端改採伺服器錨點');

            // 對齊之後再送全量就能成功
            const again = await sync.syncFull({ discoveryLevel: 6 });
            assert.equals('synced', again.status);
            assert.equals('{"discoveryLevel":6}', JSON.stringify(player().Save_Snapshot));
        } finally {
            await stopRig();
        }
    });

    return suite;
}
