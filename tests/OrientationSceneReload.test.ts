/**
 * OrientationSceneReload.test.ts — 做法 C：方向改變時重載大廳場景（純邏輯，不依賴 cc）
 */
import { assert, TestSuite } from './TestRunner';
import { OrientationSceneReloader, consumeOrientationReload, SCENE_RELOAD_DEBOUNCE_MS, sceneReloadsOnOrientation, hostRebuildsInPlace, rebuildOnRotate, createRotateRemount, type SceneReloadEnv, type RotatableHost } from '../assets/scripts/ui/core/OrientationSceneReload';
import type { Orientation } from '../assets/scripts/ui/core/OrientationRegions';
import { OrientationController } from '../assets/scripts/ui/core/OrientationCore';
import { mayApplyHallOrientation } from '../assets/scripts/ui/core/ScreenOrientationTier';

function makeEnv(scene: string) {
    const timers: Array<{ fn: () => void; cleared: boolean }> = [];
    const env = {
        scene,
        reloads: [] as string[],
        notes: [] as string[],
        currentScene() { return env.scene; },
        reload(name: string) { env.reloads.push(name); },
        notify(m: string) { env.notes.push(m); },
        setTimer(fn: () => void) { const t = { fn, cleared: false }; timers.push(t); return t; },
        clearTimer(h: unknown) { (h as { cleared: boolean }).cleared = true; },
        fire() { for (const t of timers.splice(0)) if (!t.cleared) t.fn(); },
    };
    return env satisfies SceneReloadEnv & Record<string, unknown>;
}

function makeMgr() {
    const ls = new Set<(i: { orientation: Orientation }) => void>();
    return {
        on(_e: 'changed', cb: (i: { orientation: Orientation }) => void) { ls.add(cb); return () => { ls.delete(cb); }; },
        emit(o: Orientation) { for (const cb of Array.from(ls)) cb({ orientation: o }); },
        count() { return ls.size; },
    };
}

export function createOrientationSceneReloadSuite(): TestSuite {
    const suite = new TestSuite('OrientationSceneReload');

    suite.test('只有大廳場景走重載', () => {
        assert.isTrue(sceneReloadsOnOrientation('LobbyScene'));
        assert.isFalse(sceneReloadsOnOrientation('BattleScene'));
        assert.isFalse(sceneReloadsOnOrientation('LoginScene'));
    });

    suite.test('大廳內方向改變：防抖後重載一次', () => {
        const env = makeEnv('LobbyScene');
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(mgr);
        assert.isTrue(r.handlesCurrentScene);
        mgr.emit('portrait');
        mgr.emit('landscape');
        mgr.emit('portrait');
        assert.equals(0, env.reloads.length);
        env.fire();
        assert.equals(1, env.reloads.length);
        assert.equals('LobbyScene', env.reloads[0]);
    });

    suite.test('rebuilt hall resets the built orientation, so turning back still reloads', () => {
        const env = makeEnv('LobbyScene');
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach({ ...mgr, orientation: 'portrait' });
        r.markBuilt('landscape');
        mgr.emit('portrait');
        env.fire();
        assert.equals(1, env.reloads.length);
    });

    suite.test('held change keeps the design size until the gate opens', () => {
        let open = false;
        let frame = { width: 900, height: 400 };
        const applied: number[] = [];
        const held: number[] = [];
        let changed = 0;
        const c = new OrientationController({
            getFrame: () => frame,
            getSafeInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
            applyDesign: (w) => { applied.push(w); },
            loadPref: () => null,
            savePref: () => undefined,
            driverLock: () => undefined,
            canApply: () => open,
            holdDesign: (w) => { held.push(w); },
        });
        c.on('changed', () => { changed++; });
        frame = { width: 400, height: 900 };
        c.refresh();
        assert.isTrue(c.hasDeferred);
        assert.equals('landscape', c.orientation);
        assert.equals(1, applied.length);
        assert.equals(0, changed);
        c.refresh();
        assert.equals(1, held.length);
        frame = { width: 900, height: 400 };
        c.refresh();
        assert.equals(2, applied.length);
        assert.isFalse(c.hasDeferred);
        frame = { width: 400, height: 900 };
        c.refresh();
        open = true;
        c.refresh();
        assert.isFalse(c.hasDeferred);
        assert.equals('portrait', c.orientation);
        assert.equals(1, changed);
    });

    suite.test('hall gate: popup or mounting holds; a landscape-only screen lets the rotation through', () => {
        assert.isTrue(mayApplyHallOrientation(true, ['LobbyHallHost'], 'portrait', {}));
        assert.isFalse(mayApplyHallOrientation(false, ['LobbyHallHost'], 'portrait', {}));
        assert.isFalse(mayApplyHallOrientation(true, ['OnboardingTutorialHost'], 'portrait', {}));
        assert.isTrue(mayApplyHallOrientation(true, ['MapHost'], 'landscape', { MapHost: 'landscape' }));
        assert.isFalse(mayApplyHallOrientation(true, ['MapHost'], 'portrait', { MapHost: 'landscape' }));
    });

    suite.test('非大廳場景：不重載、也不接手', () => {
        const env = makeEnv('BattleScene');
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(mgr);
        assert.isFalse(r.handlesCurrentScene);
        mgr.emit('portrait');
        env.fire();
        assert.equals(0, env.reloads.length);
    });

    suite.test('防抖期間離開大廳：不重載', () => {
        const env = makeEnv('LobbyScene');
        const mgr = makeMgr();
        new OrientationSceneReloader(env).attach(mgr);
        mgr.emit('portrait');
        env.scene = 'BattleScene';
        env.fire();
        assert.equals(0, env.reloads.length);
    });

    suite.test('守衛擋切換：回傳原因並提示；放行時回 null', () => {
        const env = makeEnv('LobbyScene');
        const r = new OrientationSceneReloader(env);
        let busy = true;
        r.registerGuard(() => (busy ? '正在輸入名稱，請先完成' : null));
        assert.equals('正在輸入名稱，請先完成', r.checkSwitchAllowed());
        assert.equals(1, env.notes.length);
        busy = false;
        assert.equals(null, r.checkSwitchAllowed());
        assert.equals(1, env.notes.length);
    });

    suite.test('守衛丟例外視為放行；取消註冊後不再擋', () => {
        const env = makeEnv('LobbyScene');
        const r = new OrientationSceneReloader(env);
        r.registerGuard(() => { throw new Error('x'); });
        const off = r.registerGuard(() => '擋');
        assert.equals('擋', r.checkSwitchAllowed());
        off();
        assert.equals(null, r.checkSwitchAllowed());
    });

    suite.test('取消訂閱後不再重載、也不再接手', () => {
        const env = makeEnv('LobbyScene');
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        const off = r.attach(mgr);
        off();
        assert.equals(0, mgr.count());
        assert.isFalse(r.handlesCurrentScene);
        mgr.emit('portrait');
        env.fire();
        assert.equals(0, env.reloads.length);
    });

    suite.test('子畫面開著時方向變了：不重載、記待重載；回到大廳殿才補做一次', () => {
        const env = Object.assign(makeEnv('LobbyScene'), { busy: true, canReloadNow() { return !env.busy; } });
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        assert.equals(0, env.reloads.length);
        assert.isTrue(r.hasPending);
        assert.isFalse(r.flushPending(), '還開著子畫面，不補做');
        env.busy = false;
        assert.isTrue(r.flushPending());
        assert.equals(1, env.reloads.length);
        assert.isFalse(r.flushPending(), '只補做一次');
    });

    suite.test('延後期間方向又轉回原本的：不需要重載', () => {
        const env = Object.assign(makeEnv('LobbyScene'), { busy: true, canReloadNow() { return !env.busy; } });
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        assert.isTrue(r.hasPending);
        mgr.emit('landscape');
        env.fire();
        env.busy = false;
        assert.isFalse(r.hasPending);
        assert.isFalse(r.flushPending());
        assert.equals(0, env.reloads.length);
    });

    suite.test('可立即重載時行為不變（沒給 canReloadNow 也一樣）', () => {
        const env = makeEnv('LobbyScene');
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        assert.equals(1, env.reloads.length);
    });

    suite.test('重載前先寫存檔；存檔失敗不重載、記待重載', async () => {
        const order: string[] = [];
        let ok = false;
        const env = Object.assign(makeEnv('LobbyScene'), { beforeReload: async () => { order.push('save'); return ok; } });
        env.reload = (n: string) => { order.push('reload:' + n); };
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        await Promise.resolve(); await Promise.resolve();
        assert.equals('save', order.join(','));
        assert.isTrue(r.hasPending);
        assert.isFalse(r.flushPending(), '重試間隔未到');
        env.fire();
        ok = true;
        assert.isTrue(r.flushPending());
        await Promise.resolve(); await Promise.resolve();
        assert.equals('save,save,reload:LobbyScene', order.join(','));
    });

    suite.test('存檔期間方向又變了：不照舊方向重載', async () => {
        let release: (v: boolean) => void = () => {};
        const env = Object.assign(makeEnv('LobbyScene'), { beforeReload: () => new Promise<boolean>((res) => { release = res; }) });
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        mgr.emit('landscape');
        release(true);
        await Promise.resolve(); await Promise.resolve();
        assert.equals(0, env.reloads.length);
    });

    suite.test('存檔期間玩家打開大街：存完不重載，關掉大街後才補做', async () => {
        let release: (v: boolean) => void = () => {};
        let idle = true;
        const env = Object.assign(makeEnv('LobbyScene'), { beforeReload: () => new Promise<boolean>((res) => { release = res; }), canReloadNow: () => idle });
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        idle = false;
        release(true);
        await Promise.resolve(); await Promise.resolve();
        assert.equals(0, env.reloads.length);
        assert.isTrue(r.hasPending);
        assert.isFalse(r.flushPending());
        idle = true;
        assert.isTrue(r.flushPending());
        release(true);
        await Promise.resolve(); await Promise.resolve();
        assert.equals(1, env.reloads.length);
        assert.isFalse(r.hasPending);
    });

    suite.test('存檔期間玩家已離開大廳：不把人拉回大廳', async () => {
        let release: (v: boolean) => void = () => {};
        const env = Object.assign(makeEnv('LobbyScene'), { beforeReload: () => new Promise<boolean>((res) => { release = res; }) });
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        env.scene = 'BattleScene';
        release(true);
        await Promise.resolve(); await Promise.resolve();
        assert.equals(0, env.reloads.length);
    });

    suite.test('轉向重載留下一次性記號，供大廳略過進場彈窗', () => {
        consumeOrientationReload();
        const env = makeEnv('LobbyScene');
        const mgr = makeMgr();
        const r = new OrientationSceneReloader(env);
        r.attach(Object.assign(mgr, { orientation: 'landscape' as Orientation }));
        mgr.emit('portrait');
        env.fire();
        assert.isTrue(consumeOrientationReload());
        assert.isTrue(!consumeOrientationReload());
    });

    suite.test('去抖時間約 300 毫秒', () => {
        assert.equals(300, SCENE_RELOAD_DEBOUNCE_MS);
    });

    suite.test('子畫面轉向重建：先跑原本的按鈕重綁，再重畫內容', () => {
        const calls: string[] = [];
        const host: RotatableHost = { rebuildWhileVisible: false, onOrientationRebuilt: () => { calls.push('bind'); } };
        rebuildOnRotate(host, () => { calls.push('refresh'); });
        assert.isTrue(host.rebuildWhileVisible);
        host.onOrientationRebuilt!('s', 'portrait');
        assert.equals('bind,refresh', calls.join(','));
        rebuildOnRotate(null, () => { calls.push('x'); });
    });

    suite.test('panel remount on rotation: calls do not overlap and it repeats until up to date', async () => {
        let wanted = 1;
        let mounted = 0;
        let calls = 0;
        const run = createRotateRemount(() => mounted !== wanted, async () => {
            calls++;
            const target = wanted;
            await Promise.resolve();
            mounted = target;
        });
        const first = run();
        wanted = 2;
        await run();
        await first;
        assert.equals(2, mounted);
        assert.equals(2, calls);
        await run();
        assert.equals(2, calls);
    });
    suite.test('畫面就地重建：非重載場景照舊；大廳只有開著且要求的畫面', () => {
        assert.isTrue(hostRebuildsInPlace(false, false, false));
        assert.isTrue(hostRebuildsInPlace(true, true, true));
        assert.isTrue(!hostRebuildsInPlace(true, true, false));
        assert.isTrue(!hostRebuildsInPlace(true, false, true));
    });

    return suite;
}
