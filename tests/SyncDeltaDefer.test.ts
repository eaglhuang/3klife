/**
 * SyncDeltaDefer — 舊伺服器不認得新欄位（stable）時，其他欄位照常同步、stable 留本機、升級後補送（PROG-2-11944）
 */
import { TestSuite, assert } from './TestRunner';
import { SyncManager } from '../assets/scripts/core/systems/SyncManager';
import { NetworkService } from '../assets/scripts/core/systems/NetworkService';
import { EventSystem } from '../assets/scripts/core/systems/EventSystem';
import { expandDeferredRoots, patchRoot, rejectedRootFromMessage, splitByRoots, withDeferredRoots, NEW_SAVE_ROOTS } from '../assets/scripts/core/systems/SyncDeltaDefer';
import { SYNC_PATCH_ROOT_KEYS } from '../server/schema/sync06-patch-whitelist';
import type { SyncJsonPatch } from '../shared/protocols';
import { DeltaPatchBuilder } from '../assets/scripts/core/services/DeltaPatchBuilder';
import { addLifeEvent, readLifeProfile, updateLifeProfile, type LifeProfileState } from '../assets/scripts/shared/LifeProfileStore';
import { sys } from 'cc';

const realFetch: typeof fetch | undefined = (globalThis as any).fetch;

interface FakeServer {
    /** 舊伺服器：白名單沒有 stable；訊息可選擇不指出是哪個 patch */
    old: boolean;
    namePatch: boolean;
    received: SyncJsonPatch[][];
    fetch: (url: string, init: { body: string }) => Promise<unknown>;
}

function fakeServer(): FakeServer {
    const srv: FakeServer = {
        old: true,
        namePatch: true,
        received: [],
        fetch: async (_url, init) => {
            const body = JSON.parse(init.body) as { patches: SyncJsonPatch[] };
            const allowed = new Set(SYNC_PATCH_ROOT_KEYS.filter((k) => !srv.old || k !== 'stable'));
            const bad = body.patches.findIndex((p) => !allowed.has(patchRoot(p.path) ?? ''));
            if (bad >= 0) {
                const message = srv.namePatch ? `Patch #${bad} path is outside the save whitelist.` : 'Bad request.';
                return { ok: false, status: 400, json: async () => ({ success: false, message }), clone() { return this; } };
            }
            srv.received.push(body.patches);
            return { ok: true, status: 200, json: async () => ({ success: true, newHash: `H${srv.received.length}`, newSessionSecret: 'S' }), clone() { return this; } };
        },
    };
    return srv;
}

export function createSyncDeltaDeferSuite(): TestSuite {
    const suite = new TestSuite('SyncDeltaDefer (舊伺服器不認得 stable，PROG-2-11944)');

    suite.test('patchRoot／rejectedRootFromMessage／splitByRoots', () => {
        assert.equals('stable', patchRoot('/stable/famousHorseIds/0') as string);
        assert.equals('a/b', patchRoot('/a~1b') as string);
        assert.isTrue(patchRoot('nope') === null);
        const ps: SyncJsonPatch[] = [{ op: 'replace', path: '/gold', value: 1 }, { op: 'add', path: '/stable', value: {} }];
        assert.equals('stable', rejectedRootFromMessage('Patch #1 path is outside the save whitelist.', ps) as string);
        assert.isTrue(rejectedRootFromMessage('Bad request.', ps) === null);
        const sp = splitByRoots(ps, new Set(['stable']));
        assert.equals(1, sp.send.length);
        assert.equals(1, sp.held.length);
    });

    suite.test('withDeferredRoots：已有就不重複；沒有就用最新存檔的值補一筆；存檔沒有該欄位就略過', () => {
        const cur = { stable: { famousHorseIds: ['h'] } };
        const added = withDeferredRoots([], new Set(['stable']), cur);
        assert.equals(1, added.length);
        assert.equals('/stable', added[0].path);
        assert.equals(1, withDeferredRoots([{ op: 'replace', path: '/stable/x', value: 1 }], new Set(['stable']), cur).length);
        assert.equals(0, withDeferredRoots([], new Set(['stable']), {}).length);
    });

    const run = async (namePatch: boolean): Promise<void> => {
        assert.isDefined(realFetch);
        const srv = fakeServer();
        srv.namePatch = namePatch;
        (sys as any).getNetworkType = () => sys.NetworkType.LAN;
        sys.localStorage.clear();
        const events = new EventSystem();
        const net = new NetworkService();
        const sync = new SyncManager();
        net.setup(events);
        sync.setServerUrl('http://old.example');
        sync.setup(events, net);
        await sync.whenHydrated();
        (net as any)._isOnline = true;
        (globalThis as any).fetch = srv.fetch;
        try {
            const base0 = { discoveryLevel: 1 };
            const cur1 = { discoveryLevel: 2, stable: { famousHorseIds: ['mount_chitu'] } };
            // 舊伺服器：其他欄位成功，stable 不遺失（留在待補送）
            const o1 = await sync.syncDelta(base0, cur1);
            assert.equals('synced', o1.status);
            assert.equals(1, srv.received.length);
            assert.equals('/discoveryLevel', srv.received[0].map((p) => p.path).join(','));
            assert.equals('stable', sync.getDeferredRoots().join(','));
            // 再同步一次（基準已前進，只改別的欄位）：仍成功，stable 仍待補送
            const cur2 = { ...cur1, discoveryLevel: 3 };
            assert.equals('synced', (await sync.syncDelta(cur1, cur2)).status);
            assert.equals('stable', sync.getDeferredRoots().join(','));
            assert.isFalse(srv.received.some((ps) => ps.some((p) => patchRoot(p.path) === 'stable')), '舊伺服器不得收到 stable');
            // 伺服器升級後：補送一次，之後不再重送
            srv.old = false;
            const cur3 = { ...cur2, discoveryLevel: 4 };
            assert.equals('synced', (await sync.syncDelta(cur2, cur3)).status);
            const last = srv.received[srv.received.length - 1];
            assert.isTrue(last.some((p) => p.path === '/stable' && JSON.stringify(p.value) === JSON.stringify(cur3.stable)), '升級後補送 stable');
            assert.equals(0, sync.getDeferredRoots().length);
            const before = srv.received.length;
            await sync.syncDelta(cur3, { ...cur3, discoveryLevel: 5 });
            assert.isFalse(srv.received[before].some((p) => patchRoot(p.path) === 'stable'), '補送後不重複送');
        } finally {
            (globalThis as any).fetch = realFetch;
            await sync.flushLocalState();
        }
    };

    suite.test('舊伺服器（訊息指出 stable）：其他欄位照常同步、stable 不遺失、升級後補送一次', async () => { await run(true); });
    suite.test('舊伺服器（訊息看不出欄位）：只把 stable 拆出去，其他欄位照常同步、升級後補送', async () => { await run(false); });

    suite.test('主公互動三欄（lordDict、lordDeeds、lordSum）一組：舊伺服器點名任一欄，三欄一起延後；其餘存檔照常送出；補送時三欄一起帶', () => {
        for (const r of ['lordDict', 'lordDeeds', 'lordSum']) assert.isTrue(NEW_SAVE_ROOTS.includes(r), `${r} 在新欄位清單`);
        const roster = { op: 'replace', path: '/roster', value: [] } as SyncJsonPatch;
        const dict = { op: 'replace', path: '/lordDict', value: '1|x|a' } as SyncJsonPatch;
        const deeds = { op: 'add', path: '/lordDeeds/g1', value: '1|1|1|0|' } as SyncJsonPatch;
        const patches = [roster, dict, deeds];
        const named = rejectedRootFromMessage('Patch #2 is outside the save whitelist', patches);
        assert.equals('lordDeeds', named ?? '', '400 點名明細');
        const roots = new Set(expandDeferredRoots([named!]));
        const split = splitByRoots(patches, roots);
        assert.equals(1, split.send.length, '只有 roster 照常送');
        assert.equals('/roster', split.send[0].path, '其餘存檔照常');
        const deferred = new Set(expandDeferredRoots(split.held.map((p) => patchRoot(p.path)!)));
        assert.equals(4, deferred.size, '三欄與 lifeProfile 都延後');
        const save = { roster: [], lordDict: '1|x|a', lordDeeds: { g1: '1|1|1|0|' }, lordSum: { g1: 's' } };
        const next = withDeferredRoots(split.send, deferred, save).map((p) => p.path).sort().join(',');
        assert.equals('/lordDeeds,/lordDict,/lordSum,/roster', next, '補送時三欄一起帶');
        assert.equals(4, expandDeferredRoots(['lordDict']).length, '只點名字典也整組延後');
    });

    suite.test('舊伺服器只拒收 lordDict、收得下 lifeProfile：讀回的人生檔案與字典一致；升級後補齊', async () => {
        assert.isDefined(realFetch);
        const local: LifeProfileState = {};
        updateLifeProfile(local, 'g1', 'fine', (p) => addLifeEvent(p, { type: 'sworn', season: 1, target: 'g2' }));
        const expected = JSON.stringify(readLifeProfile(local, 'g1'));
        assert.isTrue(!!local.lordDict && expected.includes('g2'), '前提：大事對象經字典編號');

        let old = true;
        let server: Record<string, unknown> = { discoveryLevel: 1 };
        const readBack = () => readLifeProfile(server as LifeProfileState, 'g1');
        (sys as any).getNetworkType = () => sys.NetworkType.LAN;
        sys.localStorage.clear();
        const events = new EventSystem();
        const net = new NetworkService();
        const sync = new SyncManager();
        net.setup(events);
        sync.setServerUrl('http://old.example');
        sync.setup(events, net);
        await sync.whenHydrated();
        (net as any)._isOnline = true;
        (globalThis as any).fetch = async (_url: string, init: { body: string }) => {
            const patches = (JSON.parse(init.body) as { patches: SyncJsonPatch[] }).patches;
            const bad = old ? patches.findIndex((p) => patchRoot(p.path) === 'lordDict') : -1;
            if (bad >= 0) {
                return { ok: false, status: 400, json: async () => ({ success: false, message: `Patch #${bad} path is outside the save whitelist.` }), clone() { return this; } };
            }
            server = DeltaPatchBuilder.applyStrict(server, patches) as Record<string, unknown>;
            return { ok: true, status: 200, json: async () => ({ success: true, newHash: 'H', newSessionSecret: 'S' }), clone() { return this; } };
        };
        try {
            const cur = { discoveryLevel: 2, ...local };
            assert.equals('synced', (await sync.syncDelta({ discoveryLevel: 1 }, cur)).status);
            assert.equals(2, server.discoveryLevel as number, '其他欄位照送');
            const got = readBack();
            assert.isTrue(got === null || JSON.stringify(got) === expected, `伺服器讀回不一致：${JSON.stringify(got)}`);
            old = false;
            assert.equals('synced', (await sync.syncDelta(cur, { ...cur, discoveryLevel: 3 })).status);
            assert.equals(expected, JSON.stringify(readBack()), '升級後讀回與本機一致');
            assert.isFalse(sync.getDeferredRoots().some((r) => r === 'lordDict' || r === 'lifeProfile'), '補送後不再待補');
        } finally {
            (globalThis as any).fetch = realFetch;
            await sync.flushLocalState();
        }
    });

    return suite;
}
