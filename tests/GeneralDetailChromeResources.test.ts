/**
 * GeneralDetailChromeResources.test.ts — 人物頁背景與立繪的借用：換圖不累積、關頁後全部歸還；
 * 載圖在關頁後才回來，不寫進已銷毀的節點，且要還掉這筆借用。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc = require('cc');
import { createResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
const { GeneralDetailChromePresenter } = require('../assets/scripts/ui/components/character-ds3/GeneralDetailChromePresenter');

type Pending = { path: string; resolve: () => void };

/** 真的 ResourceHub（借用帳目）接假後端：載入可延後回來，dispose 計入 live */
function fakeHub(deferred: boolean) {
    let live = 0;
    const pending: Pending[] = [];
    const backend = {
        load(req: { path: string; kind: string }): Promise<{ asset: unknown; dispose: () => void }> {
            const make = () => {
                live++;
                let disposed = false;
                const asset: Record<string, unknown> = {
                    path: req.path, kind: req.kind, width: 64, height: 64, name: req.path, originalSize: { width: 64, height: 64 }, offset: { x: 0, y: 0 },
                    rect: { x: 0, y: 0, width: 64, height: 64, clone() { return { ...this }; } },
                    addRef() { return this; }, decRef() { return this; }, reset() { /* no-op */ },
                };
                asset.texture = asset;
                return { asset, dispose: () => { if (!disposed) { disposed = true; live--; } } };
            };
            if (!deferred) return Promise.resolve(make());
            return new Promise((resolve) => pending.push({ path: req.path, resolve: () => resolve(make()) }));
        },
        has: () => true,
        instantiate: () => { throw new Error('not used'); },
    };
    const hub = createResourceHub(backend as never);
    return { hub, live: () => live, pending, flush: () => pending.splice(0).forEach((p) => p.resolve()) };
}

function installServices(hub: ReturnType<typeof fakeHub>['hub']): () => void {
    const holder = ServiceLoader as unknown as { instance: unknown };
    const old = holder.instance;
    holder.instance = { resource: { scope: (name: string) => hub.scope(name) }, i18n: { t: (k: string) => k } };
    const unpatch = patchStubs();
    return () => { holder.instance = old; unpatch(); };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** 只在本檔測試期間補假引擎缺的東西；回傳的函式把全域 cc 原樣還回去，避免污染其他測試 */
function patchStubs(): () => void {
    const targets: object[] = [cc, cc.Node.prototype, cc.Sprite.prototype, cc.UITransform.prototype, cc.Texture2D, cc.Texture2D.prototype, cc.resources];
    const before = targets.map((t) => Object.getOwnPropertyDescriptors(t));
    const nodeProto = (cc.Node as unknown as { prototype: Record<string, unknown> }).prototype;
    const spriteProto = (cc.Sprite as unknown as { prototype: Record<string, unknown> }).prototype;
    for (const proto of [nodeProto, spriteProto]) if (proto.isValid === undefined) proto.isValid = true;
    const uiProto = (cc.UITransform as unknown as { prototype: Record<string, unknown> }).prototype;
    if (uiProto.setAnchorPoint === undefined) uiProto.setAnchorPoint = function () { return this; };
    // 測試用節點只補頁面會呼叫到的引擎方法（不改任何正式程式）
    const nodeFns: Record<string, unknown> = {
        addChild(this: { children: unknown[]; parent?: unknown }, child: { parent?: unknown }) { this.children.push(child); child.parent = this; },
        removeFromParent(this: { parent?: { children: unknown[] } | null }) { this.parent?.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; },
        destroy(this: { isValid: boolean }) { this.isValid = false; return true; },
        setPosition() { /* no-op */ },
        setScale() { /* no-op */ },
        setSiblingIndex() { /* no-op */ },
        getSiblingIndex() { return 0; },
        once() { /* no-op */ },
    };
    const tex = cc.Texture2D as unknown as { PixelFormat?: unknown };
    if (tex.PixelFormat === undefined) tex.PixelFormat = { RGBA8888: 0 };
    const res = cc.resources as unknown as { getInfoWithPath?: unknown };
    if (res.getInfoWithPath === undefined) res.getInfoWithPath = () => null;
    const texProto = (cc.Texture2D as unknown as { prototype: Record<string, unknown> }).prototype;
    for (const key of ['reset', 'uploadData']) if (texProto[key] === undefined) texProto[key] = () => undefined;
    if (!Object.getOwnPropertyDescriptor(uiProto, 'contentSize')) {
        Object.defineProperty(uiProto, 'contentSize', { configurable: true, get(this: { width?: number; height?: number }) { return { width: this.width ?? 0, height: this.height ?? 0 }; } });
    }
    for (const key of ['position', 'worldPosition', 'scale']) {
        if (!Object.getOwnPropertyDescriptor(nodeProto, key)) {
            Object.defineProperty(nodeProto, key, {
                configurable: true,
                get(this: Record<string, unknown>) { return (this[`_${key}`] ??= { x: 1, y: 1, z: 0 }); },
                set(this: Record<string, unknown>, v: unknown) { this[`_${key}`] = v; },
            });
        }
    }
    for (const [key, fn] of Object.entries(nodeFns)) if (nodeProto[key] === undefined) nodeProto[key] = fn;
    return () => targets.forEach((t, i) => {
        const old = before[i] as Record<string, PropertyDescriptor>;
        for (const key of Object.getOwnPropertyNames(t)) if (!(key in old)) Reflect.deleteProperty(t, key);
        for (const key of Object.keys(old)) if (old[key].configurable) Object.defineProperty(t, key, old[key]); else if (old[key].writable) (t as Record<string, unknown>)[key] = old[key].value;
    });
}

function parentNode(): any {
    const parent = new cc.Node('Parent');
    (parent as unknown as { isValid: boolean }).isValid = true;
    return parent;
}

/** 人物頁的假節點表：背景與立繪框都掛在同一個父節點下 */
function chromeHost() {
    const parent = parentNode();
    const nodes = new Map<string, any>();
    for (const name of ['BackgroundFull', 'PortraitImage']) {
        const n = new cc.Node(name);
        (n as unknown as { isValid: boolean }).isValid = true;
        n.parent = parent;
        nodes.set(name, n);
    }
    const host = {
        requireNode: (path: string) => { const n = nodes.get(path); if (!n) throw new Error(`no node ${path}`); return n; },
        findNode: (path: string) => nodes.get(path) ?? null,
        mainRoot: () => parent,
        currentConfig: () => null,
        portraitVisible: () => true,
        activeTab: () => 'Overview' as const,
        binder: () => null,
        skinResolver: () => ({ resolveColor: () => new cc.Color(255, 255, 255, 255) }),
        setButtonVisualState: () => undefined,
        owner: () => ({}),
    };
    return { host, bg: nodes.get('BackgroundFull')!, portrait: nodes.get('PortraitImage')! };
}

export function createGeneralDetailChromeResourcesSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailChromePresenter 圖片借用歸還');

    suite.test('換背景與立繪十次：借用數回到起點，帳上沒有殘留', async () => {
        const fake = fakeHub(false);
        const restore = installServices(fake.hub);
        try {
            const start = fake.live();
            for (let i = 0; i < 10; i++) {
                const { host } = chromeHost();
                const presenter = new GeneralDetailChromePresenter(host as never);
                await presenter.loadBackground(`bg/${i % 2 ? 'a' : 'b'}`);
                await presenter.loadPortrait(`portrait/${i}`);
                await presenter.loadBackground(`bg/c${i}`);
                assert.isTrue(fake.live() > start, '換圖應該借到圖（測試前提）');
                presenter.dispose();
                await settle();
                assert.equals(fake.live(), start, `第 ${i + 1} 次關閉後借用沒有歸還`);
            }
            assert.equals(fake.hub.stats().borrows, 0);
        } finally {
            restore();
        }
    });

    suite.test('同一頁連續換背景：只保留最後一張的借用', async () => {
        const fake = fakeHub(false);
        const restore = installServices(fake.hub);
        try {
            const { host } = chromeHost();
            const presenter = new GeneralDetailChromePresenter(host as never);
            for (let i = 0; i < 5; i++) await presenter.loadBackground(`bg/${i}`);
            await settle();
            assert.equals(fake.live(), 1, '只能剩一張背景的借用');
            presenter.dispose();
            await settle();
            assert.equals(fake.live(), 0);
        } finally {
            restore();
        }
    });

    suite.test('關頁後才回來的圖：不寫進已銷毀的節點，借用立刻還掉', async () => {
        const fake = fakeHub(true);
        const restore = installServices(fake.hub);
        try {
            const { host, bg, portrait } = chromeHost();
            const presenter = new GeneralDetailChromePresenter(host as never);
            const bgDone = presenter.loadBackground('bg/late').catch(() => undefined);
            const portraitDone = presenter.loadPortrait('portrait/late');
            assert.isTrue(fake.pending.length > 0, '應該還在載入（測試前提）');
            presenter.dispose();
            bg.destroy();
            portrait.destroy();
            fake.flush();
            await Promise.all([bgDone, portraitDone]);
            await settle();
            const bgSprite = bg.getComponent(cc.Sprite) as unknown as { spriteFrame: unknown } | null;
            assert.isTrue(!bgSprite || bgSprite.spriteFrame === null || bgSprite.spriteFrame === undefined, '背景不該被寫入');
            assert.equals(fake.live(), 0, '關頁後才回來的圖必須立刻還掉');
            assert.equals(fake.hub.stats().borrows, 0);
        } finally {
            restore();
        }
    });

    return suite;
}
