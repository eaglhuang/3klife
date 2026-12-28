/**
 * DomesticOutcomeViewResources.test.ts — 內政成果演出的插圖借用：收起十次後全部歸還；
 * 插圖在收起後才回來，不寫進已收起的畫面，且要還掉這筆借用。
 */
import { assert, TestSuite } from './TestRunner';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cc = require('cc');
import type { OutcomeCue } from '../assets/scripts/ui/core/DomesticOutcomePlayback';
import { createResourceHub } from '../assets/scripts/core/systems/ResourceHubCore';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
const { DomesticOutcomeView } = require('../assets/scripts/ui/components/DomesticOutcomeView');
import * as outcomePlayback from '../assets/scripts/ui/core/DomesticOutcomePlayback';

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
    holder.instance = { resource: { scope: (name: string) => hub.scope(name) }, i18n: { t: (k: string) => k, getFont: () => null } };
    const unpatch = patchStubs();
    stubEngineGlobals();
    // 正式表目前沒有插圖路徑；測試時給一張假路徑，只替換這個查表函式，結束還原
    const mod = outcomePlayback as unknown as { domesticArtFor: (...args: unknown[]) => unknown };
    const originalArt = mod.domesticArtFor;
    mod.domesticArtFor = () => ({ path: 'sprites/domestic/farming', placeholder: false, color: null });
    return () => { holder.instance = old; mod.domesticArtFor = originalArt; unpatch(); };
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
    const parent = new cc.Node('Canvas');
    (parent as unknown as { isValid: boolean }).isValid = true;
    return parent;
}

/** 演出用到的引擎全域：director／game 在測試 stub 裡只是空函式 */
function stubEngineGlobals(): void {
    const c = cc as unknown as Record<string, unknown>;
    c.director = { on() { /* no-op */ }, off() { /* no-op */ } };
    c.Director = { EVENT_BEFORE_UPDATE: 'before-update' };
    c.game = { deltaTime: 0.016 };
}

const cue = { taskId: 'farming', resourceLabel: '糧草', amount: 138 } as unknown as OutcomeCue;

export function createDomesticOutcomeViewResourcesSuite(): TestSuite {
    const suite = new TestSuite('DomesticOutcomeView 插圖借用歸還');
    suite.test('收起十次：借用數回到起點，帳上沒有殘留', async () => {
        const fake = fakeHub(false);
        const restore = installServices(fake.hub);
        try {
            const view = new DomesticOutcomeView();
            const host = parentNode();
            const start = fake.live();
            for (let i = 0; i < 10; i++) {
                void view.show(host, cue);
                await settle();
                assert.isTrue(fake.live() > start, '演出應該借到插圖（測試前提）');
                view.dismiss();
                await settle();
                assert.equals(fake.live(), start, `第 ${i + 1} 次收起後借用沒有歸還`);
            }
            assert.equals(fake.hub.stats().borrows, 0);
            view.dispose();
        } finally {
            restore();
        }
    });

    suite.test('收起後才回來的插圖：不貼到畫面上，借用立刻還掉', async () => {
        const fake = fakeHub(true);
        const restore = installServices(fake.hub);
        try {
            const view = new DomesticOutcomeView();
            const host = parentNode();
            void view.show(host, cue);
            assert.isTrue(fake.pending.length > 0, '應該還在載入（測試前提）');
            view.dismiss();
            fake.flush();
            await settle();
            const image = (view as unknown as { _image: { spriteFrame: unknown } })._image;
            assert.isTrue(image.spriteFrame === null || image.spriteFrame === undefined, '收起後的插圖不該被貼上');
            assert.equals(fake.live(), 0, '收起後才回來的插圖必須立刻還掉');
            assert.equals(fake.hub.stats().borrows, 0);
            view.dispose();
        } finally {
            restore();
        }
    });

    return suite;
}
