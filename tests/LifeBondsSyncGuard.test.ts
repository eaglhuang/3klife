/**
 * LifeBondsSyncGuard.test.ts — 生活圈結親生子（PROG-2-12616）的「提親排除」與「同步保護」
 *
 * 1. 已在生活圈結親者，從玩家提親（結緣納配偶）排除：名單門檻、執行入口、本機 API 命令都擋；知己（尚未結親）與結拜不受影響
 * 2. 反向：玩家配偶不能在生活圈結親
 * 3. 舊伺服器（白名單沒有 lifeBonds、lifeChildren）遇到帶這兩欄的客戶端：實測行為
 *    - delta：400 → 客戶端把該欄位留本機、其餘照送（既有 SyncDeltaDefer 機制）
 *    - full：整包 400，客戶端回 failed，沒有任何欄位進伺服器
 *    - 409 衝突重送：重送被 400 退回 → server-wins，本機未送出的變更與兩欄一併被伺服器版本取代
 * 4. 功能旗標（life-bonds.json bondsEnabled，預設關）：關閉時不新增結親生子、兩欄不上傳（delta／full）、
 *    本機既有資料不被清掉（存讀、衝突取代都保留）；開啟後補送一次
 */
import { setAffection } from './AffectionRig';
import { readFileSync } from 'fs';
import { join } from 'path';
import { sys } from 'cc';
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { createLocalApi } from '../assets/scripts/core/api/localserver/createLocalApi';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { CloudSaveSync, type CloudSaveSyncPort } from '../assets/scripts/core/managers/CloudSaveSync';
import {
    isLifeBondsEnabled, LIFE_BONDS_CONFIG, lifeBondsHeldBackRoots, setLifeBondsEnabled, type LifeBond,
} from '../assets/scripts/core/life/LifeBonds';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { SyncManager, type SaveSyncOutcome } from '../assets/scripts/core/systems/SyncManager';
import { NetworkService } from '../assets/scripts/core/systems/NetworkService';
import { EventSystem } from '../assets/scripts/core/systems/EventSystem';
import { patchRoot } from '../assets/scripts/core/systems/SyncDeltaDefer';
import { isApiFail } from '../assets/scripts/shared/api/ApiProtocol';
import { SYNC_PATCH_ROOT_KEYS, validateSyncFullSaveKeys, validateSyncPatchPaths } from '../server/schema/sync06-patch-whitelist';
import type { SyncJsonPatch } from '../shared/protocols';

const ROOT = join(__dirname, '..');
const generals = JSON.parse(readFileSync(join(ROOT, 'assets/resources/data/generals.json'), 'utf8')) as GeneralConfig[];
const readJson = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(ROOT, `assets/resources/data/${name}.json`), 'utf8')) as Record<string, unknown>;

const realFetch: typeof fetch | undefined = (globalThis as any).fetch;

const BONDS: LifeBond[] = [{ a: 'g_a', b: 'g_b', kind: 'married', seasonIndex: 2 }];
const CHILDREN = [{ parentA: 'g_a', parentB: 'g_b', childId: 'lifechild:g_a:g_b:1', seasonIndex: 8 }];

/** 每個測試結束都把旗標還原成「讀設定檔」 */
async function withFlag(value: boolean | null, fn: () => Promise<void> | void): Promise<void> {
    setLifeBondsEnabled(value);
    try { await fn(); } finally { setLifeBondsEnabled(null); }
}

// ---------- 提親排除 ----------

type RivalsHolder = { _rivals: { nations: Array<{ id: string; relation: number; officerRoster?: { officers: Array<{ generalId: string }>; tallies: unknown[] } }> }; _lifeBonds: LifeBond[] };

async function newBundle() {
    const session = new GameSession(5);
    session.setRosterStore(new InMemoryRosterStore());
    session.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    session.setAutoSave(false);
    session.setRandomSource(() => 0.5);
    session.setGeneralTemplates(generals);
    session.configureFamily({ ...readJson('family-config'), spouseCapByHallLevel: { '1': 4, '2': 4, '3': 4, '4': 4, '5': 4 } });
    session.configureOccupancyMatrix(readJson('occupancy-matrix'));
    await session.startNewGameWithStarters(5, generals, {});
    const bundle = createLocalApi(new PlayerSaveService(new MemoryStorageAdapter()), { now: () => 1_000 });
    bundle.setFamilyHost(session.spouseHost);
    let seq = 0;
    const cmd = <T>(args: Record<string, unknown>) => bundle.api.cmd<T>('family.enrollSpouse', args, { idemKey: `lb:${seq++}` });
    const holder = session as unknown as RivalsHolder;
    const girl = generals.find((g) => g.id === 'diao-chan') as GeneralConfig;
    holder._rivals = { nations: holder._rivals.nations.map((n) => (n.id === 'wei'
        ? { ...n, officerRoster: { officers: [{ generalId: girl.id }], tallies: [] } } : n)) };
    setAffection(session, girl.id, 100);
    return { session, cmd, holder, girl };
}

// ---------- 舊／新伺服器模擬 ----------

interface FakeServer {
    /** 舊伺服器：白名單沒有 lifeBonds、lifeChildren */
    old: boolean;
    namePatch: boolean;
    /** 下一次 /sync/delta 先回 409（別台裝置已前進） */
    conflictOnce: boolean;
    serverSnapshot: Record<string, unknown>;
    deltas: SyncJsonPatch[][];
    fulls: Array<Record<string, unknown>>;
    fetch: (url: string, init: { body: string }) => Promise<unknown>;
}

const respond = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body, clone() { return this; } });

function fakeServer(): FakeServer {
    const srv: FakeServer = {
        old: true, namePatch: true, conflictOnce: false, serverSnapshot: { discoveryLevel: 9 }, deltas: [], fulls: [],
        fetch: async (url, init) => {
            const body = JSON.parse(init.body) as { patches?: SyncJsonPatch[]; saveData?: Record<string, unknown> };
            const oldRoots = new Set(SYNC_PATCH_ROOT_KEYS.filter((k) => k !== 'lifeBonds' && k !== 'lifeChildren'));
            if (url.endsWith('/sync/pull')) return respond(200, { success: true, snapshot: srv.serverSnapshot, anchorHash: 'SRV', serverTime: 1 });
            if (url.endsWith('/sync/full')) {
                const keys = Object.keys(body.saveData ?? {});
                const bad = srv.old ? keys.find((k) => !oldRoots.has(k)) : undefined;
                const msg = bad !== undefined ? `saveData field "${bad}" is outside the save whitelist.` : validateSyncFullSaveKeys(body.saveData);
                if (msg) return respond(400, { success: false, message: msg });
                srv.fulls.push(body.saveData ?? {});
                return respond(200, { success: true, newHash: `F${srv.fulls.length}`, newSessionSecret: 'S' });
            }
            const patches = body.patches ?? [];
            if (srv.conflictOnce) { srv.conflictOnce = false; return respond(409, { success: false, message: 'baseHash does not match server anchor; full sync required.' }); }
            const badIdx = srv.old ? patches.findIndex((p) => !oldRoots.has(patchRoot(p.path) ?? '')) : -1;
            if (badIdx >= 0) return respond(400, { success: false, message: srv.namePatch ? `Patch #${badIdx} path is outside the save whitelist.` : 'Bad request.' });
            const real = validateSyncPatchPaths(patches);
            if (real) return respond(400, { success: false, message: real });
            srv.deltas.push(patches);
            return respond(200, { success: true, newHash: `D${srv.deltas.length}`, newSessionSecret: 'S' });
        },
    };
    return srv;
}

async function withSync(srv: FakeServer, held: () => readonly string[], fn: (sync: SyncManager) => Promise<void>): Promise<void> {
    assert.isDefined(realFetch);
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
    sync.setHeldBackRoots(held);
    (globalThis as any).fetch = srv.fetch;
    try { await fn(sync); } finally {
        (globalThis as any).fetch = realFetch;
        await sync.flushLocalState();
    }
}

const rootsOf = (patches: SyncJsonPatch[][]): string[] => patches.flat().map((p) => patchRoot(p.path) ?? '');

export function createLifeBondsSyncGuardSuite(): TestSuite {
    const suite = new TestSuite('LifeBondsSyncGuard 提親排除與同步保護 (PROG-2-12616)');

    // ===== 1. 提親排除 =====

    suite.test('已在生活圈結親：提親門檻回 null、執行入口擋下、本機 API 命令回 E364；家族沒有新增', async () => {
        const { session, cmd, holder, girl } = await newBundle();
        assert.isTrue(session.bondMarriageThreshold(girl.id) !== null, '前提：結親前她在提親名單');
        holder._lifeBonds = [{ a: girl.id < 'zz' ? girl.id : 'zz', b: girl.id < 'zz' ? 'zz' : girl.id, kind: 'married', seasonIndex: 1 }];
        assert.isTrue(session.isLifeBondMarried(girl.id));
        assert.isTrue(session.bondMarriageThreshold(girl.id) === null, '不在提親名單');
        const direct = session.enrollBondSpouse(girl.id);
        assert.isFalse(direct.ok);
        assert.equals('not-eligible', direct.reason as string);
        const viaApi = await cmd({ source: 'bond', generalId: girl.id });
        assert.isTrue(isApiFail(viaApi) && viaApi.errorCode === 'E364', '本機 API 命令同樣被擋');
        assert.isFalse(session.isSpouse(girl.id));
        assert.isFalse(session.roster.some((g) => g.id === girl.id), '她沒有被移進我方名冊');
    });

    suite.test('只是知己（未結親）不排除；旗標關閉也不影響排除（本機既有結親資料仍算數）', async () => {
        const { session, holder, girl } = await newBundle();
        holder._lifeBonds = [{ a: 'aaa', b: girl.id, kind: 'confidant', seasonIndex: 1 }];
        assert.isFalse(session.isLifeBondMarried(girl.id));
        assert.isTrue(session.bondMarriageThreshold(girl.id) !== null);
        await withFlag(false, async () => {
            holder._lifeBonds = [{ a: 'aaa', b: girl.id, kind: 'married', seasonIndex: 1 }];
            assert.isTrue(session.bondMarriageThreshold(girl.id) === null);
            assert.isFalse(session.enrollBondSpouse(girl.id).ok);
        });
    });

    suite.test('反向：玩家配偶不能在生活圈結親（旗標開啟時）', async () => {
        const { session, holder, girl } = await newBundle();
        await withFlag(true, async () => {
            assert.isTrue(session.enrollBondSpouse(girl.id).ok, '前提：她成為玩家配偶');
            const boy = session.roster.find((g) => g.gender === '男' && (g.age ?? 0) >= 18) as GeneralConfig;
            holder._lifeBonds = [{ a: boy.id < girl.id ? boy.id : girl.id, b: boy.id < girl.id ? girl.id : boy.id, kind: 'confidant', seasonIndex: 1 }];
            (session as unknown as { pairAffinity: () => number }).pairAffinity = () => 100;
            const out = session.marryLifeConfidants(boy.id, girl.id);
            assert.isFalse(out.ok);
            assert.equals('unavailable', out.reason as string);
        });
    });

    // ===== 2. 旗標預設與關閉行為 =====

    suite.test('旗標預設關（設定檔 bondsEnabled=false）；關閉時不新增知己／結親／生子', async () => {
        assert.isFalse(LIFE_BONDS_CONFIG.bondsEnabled === true, '設定檔預設關');
        assert.isFalse(isLifeBondsEnabled());
        assert.equals('lifeBonds,lifeChildren', lifeBondsHeldBackRoots().join(','));
        const { session } = await newBundle();
        assert.equals('disabled', session.becomeLifeConfidants('x', 'y').reason as string);
        assert.equals('disabled', session.marryLifeConfidants('x', 'y').reason as string);
        assert.equals('disabled', session.haveLifeBondChild('x', 'y').reason as string);
        await withFlag(true, () => {
            assert.equals(0, lifeBondsHeldBackRoots().length);
        });
    });

    suite.test('旗標開啟：回到原本的判定（名冊外的人 notInRoster）', async () => {
        const { session } = await newBundle();
        await withFlag(true, () => {
            assert.equals('notInRoster', session.becomeLifeConfidants('nobody_a', 'nobody_b').reason as string);
        });
    });

    suite.test('舊檔（沒有兩欄）：旗標關讀入為空、存檔不寫兩欄', async () => {
        const adapter = new MemoryStorageAdapter();
        const s = new GameSession(51);
        s.setSaveService(new PlayerSaveService(adapter));
        s.startNewGame(51);
        await s.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, raw.lifeBonds);
        const r = new GameSession(52);
        r.setSaveService(new PlayerSaveService(adapter));
        assert.isTrue(await r.load());
        assert.equals(0, r.lifeBonds.length);
        await r.save();
        const again = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.equals(undefined, again.lifeBonds);
        assert.equals(undefined, again.lifeChildren);
    });

    suite.test('有資料、旗標關閉：讀回不清、再存仍在本機存檔（只是不上傳）', async () => {
        await withFlag(false, async () => {
            const adapter = new MemoryStorageAdapter();
            const s = new GameSession(53);
            s.setSaveService(new PlayerSaveService(adapter));
            s.startNewGame(53);
            await s.save();
            const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
            raw.lifeBonds = BONDS;
            raw.lifeChildren = CHILDREN;
            await adapter.set(PLAYER_SAVE_KEY, raw);
            const r = new GameSession(54);
            r.setSaveService(new PlayerSaveService(adapter));
            assert.isTrue(await r.load());
            assert.equals(1, r.lifeBonds.length);
            assert.equals(1, r.lifeDojoCandidates().length);
            await r.save();
            const again = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
            assert.equals(JSON.stringify(BONDS), JSON.stringify(again.lifeBonds));
            assert.equals(JSON.stringify(CHILDREN), JSON.stringify(again.lifeChildren));
        });
    });

    // ===== 3. 舊伺服器實測 =====

    suite.test('實測：舊伺服器收到 delta（旗標開、訊息指出欄位）→ 400 後兩欄留本機、其他欄位照送', async () => {
        const srv = fakeServer();
        await withSync(srv, () => [], async (sync) => {
            const o = await sync.syncDelta({ discoveryLevel: 1 }, { discoveryLevel: 2, lifeBonds: BONDS, lifeChildren: CHILDREN });
            assert.equals('synced', o.status);
            assert.equals('/discoveryLevel', srv.deltas[0].map((p) => p.path).join(','));
            assert.equals('lifeBonds,lifeChildren', sync.getDeferredRoots().sort().join(','));
        });
    });

    suite.test('實測：舊伺服器收到 delta（訊息看不出欄位）→ 兩欄一併拆出，其他欄位照送', async () => {
        const srv = fakeServer();
        srv.namePatch = false;
        await withSync(srv, () => [], async (sync) => {
            const o = await sync.syncDelta({ discoveryLevel: 1 }, { discoveryLevel: 2, lifeBonds: BONDS, lifeChildren: CHILDREN });
            assert.equals('synced', o.status);
            assert.isFalse(rootsOf(srv.deltas).some((r) => r === 'lifeBonds' || r === 'lifeChildren'));
        });
    });

    suite.test('實測：舊伺服器收到 full（旗標開）→ 整包 400、回 failed、沒有任何欄位進伺服器', async () => {
        const srv = fakeServer();
        await withSync(srv, () => [], async (sync) => {
            const o = await sync.syncFull({ discoveryLevel: 2, lifeBonds: BONDS });
            assert.equals('failed', o.status);
            assert.equals(0, srv.fulls.length, '連 discoveryLevel 都沒進去：整包被拒');
        });
    });

    suite.test('實測：舊伺服器 + 409 衝突重送（旗標開）→ 重送被 400，server-wins，本機兩欄隨伺服器版取代', async () => {
        const srv = fakeServer();
        srv.conflictOnce = true;
        await withSync(srv, () => [], async (sync) => {
            const o = await sync.syncDelta({ discoveryLevel: 1 }, { discoveryLevel: 2, lifeBonds: BONDS }) as SaveSyncOutcome;
            assert.equals('server-wins', o.status);
            const snap = (o as { snapshot: Record<string, unknown> }).snapshot;
            assert.equals(undefined, snap.lifeBonds, '伺服器版沒有 lifeBonds：本機的結親資料被取代');
        });
    });

    // ===== 4. 旗標關閉的同步保護 =====

    suite.test('旗標關：delta 不帶兩欄（舊伺服器完全不被觸發 400）、其他欄位照送；兩欄記為待補送', async () => {
        const srv = fakeServer();
        let requests = 0;
        const inner = srv.fetch;
        srv.fetch = (u, i) => { requests++; return inner(u, i); };
        await withSync(srv, () => lifeBondsHeldBackRoots(), async (sync) => {
            const o = await sync.syncDelta({ discoveryLevel: 1 }, { discoveryLevel: 2, lifeBonds: BONDS, lifeChildren: CHILDREN });
            assert.equals('synced', o.status);
            assert.equals(1, requests, '一次就成功，沒有 400 重試');
            assert.equals('/discoveryLevel', srv.deltas[0].map((p) => p.path).join(','));
            assert.equals('lifeBonds,lifeChildren', sync.getDeferredRoots().sort().join(','));
            // 基準（上一份存檔）已含兩欄、現在存檔也含：仍然不上傳，也不會產生 remove patch
            const o2 = await sync.syncDelta({ discoveryLevel: 2, lifeBonds: BONDS }, { discoveryLevel: 3, lifeBonds: BONDS });
            assert.equals('synced', o2.status);
            assert.isFalse(rootsOf(srv.deltas).some((r) => r === 'lifeBonds' || r === 'lifeChildren'));
        });
    });

    suite.test('旗標關：full 不帶兩欄；舊伺服器照常接受', async () => {
        const srv = fakeServer();
        await withSync(srv, () => lifeBondsHeldBackRoots(), async (sync) => {
            const o = await sync.syncFull({ discoveryLevel: 2, lifeBonds: BONDS, lifeChildren: CHILDREN });
            assert.equals('synced', o.status);
            assert.equals('discoveryLevel', Object.keys(srv.fulls[0]).join(','));
        });
    });

    suite.test('旗標關：離線排隊的 delta 也不帶兩欄', async () => {
        const srv = fakeServer();
        await withSync(srv, () => lifeBondsHeldBackRoots(), async (sync) => {
            (sync as any).network = { isOnline: false };
            assert.equals('queued', (await sync.syncDelta({ discoveryLevel: 1 }, { discoveryLevel: 2, lifeBonds: BONDS })).status);
            const queued = (sync as any).deltaPatchQueue as Array<{ base: object; current: object }>;
            assert.isFalse('lifeBonds' in queued[0].current);
        });
    });

    suite.test('旗標關轉開、伺服器已升級：存檔沒再變動也補送一次兩欄，之後不重送', async () => {
        const srv = fakeServer();
        srv.old = false;
        let enabled = false;
        await withSync(srv, () => (enabled ? [] : lifeBondsHeldBackRoots()), async (sync) => {
            const cur = { discoveryLevel: 2, lifeBonds: BONDS, lifeChildren: CHILDREN };
            await sync.syncDelta({ discoveryLevel: 1 }, cur);
            assert.isFalse(rootsOf(srv.deltas).includes('lifeBonds'));
            enabled = true;
            await sync.syncDelta(cur, { ...cur, discoveryLevel: 3 });
            const last = srv.deltas[srv.deltas.length - 1];
            assert.isTrue(last.some((p) => p.path === '/lifeBonds' && JSON.stringify(p.value) === JSON.stringify(BONDS)), '補送 lifeBonds');
            assert.isTrue(last.some((p) => p.path === '/lifeChildren'), '補送 lifeChildren');
            assert.equals(0, sync.getDeferredRoots().length);
            const before = srv.deltas.length;
            await sync.syncDelta({ ...cur, discoveryLevel: 3 }, { ...cur, discoveryLevel: 4 });
            assert.isFalse(rootsOf([srv.deltas[before]]).includes('lifeBonds'), '補送後不重送');
        });
    });

    suite.test('CloudSaveSync：旗標關時衝突取代伺服器版本，本機既有兩欄補回；旗標開則不補', async () => {
        const port: CloudSaveSyncPort = { isServerConfigured: () => true, syncDelta: async () => ({ status: 'synced' }) };
        const applied: Array<Record<string, unknown>> = [];
        const session = { applySnapshot: async (s: unknown) => { applied.push(s as Record<string, unknown>); } };
        const local = { savedAt: 'x', discoveryLevel: 2, lifeBonds: BONDS, lifeChildren: CHILDREN } as unknown as Parameters<CloudSaveSync['onSaved']>[0];
        const server = { status: 'server-wins', snapshot: { savedAt: 'y', discoveryLevel: 9 }, reason: 'r' } as SaveSyncOutcome;
        const held = new CloudSaveSync(port, session, () => undefined, () => ['lifeBonds', 'lifeChildren']);
        await held.onSaved(local);
        await held.onConflictResolved(server);
        assert.equals(9, applied[0].discoveryLevel as number, '其他欄位以伺服器為準');
        assert.equals(JSON.stringify(BONDS), JSON.stringify(applied[0].lifeBonds));
        assert.equals(JSON.stringify(CHILDREN), JSON.stringify(applied[0].lifeChildren));
        const open = new CloudSaveSync(port, session, () => undefined, () => []);
        await open.onSaved(local);
        await open.onConflictResolved(server);
        assert.equals(undefined, applied[1].lifeBonds);
    });

    return suite;
}
