/**
 * AvatarRelease.test.ts — 武將頭像一張一張載、離開就還。
 * 用真的 ResourceManager（只把 cc 的 resources.load 換成假資產），量它的持有數。
 */
import { Node, resources, ScrollView, Sprite, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
// require：靜態 import 會把清單畫面拉進 tsc，既有的 cc 型別宣告缺項會跟著報錯
const { GeneralListComposite } = require('../assets/scripts/ui/components/GeneralListComposite');
const { WorldWarShowLayer } = require('../assets/scripts/ui/world/WorldWarShowLayer');
import { GeneralQuickViewComposite } from '../assets/scripts/ui/components/GeneralQuickViewComposite';

interface FakeAsset { path: string; refs: number; addRef(): void; decRef(): void }

class World {
    readonly rm = new ResourceManager();
    readonly assets = new Map<string, FakeAsset>();
    /** 開著時載圖回呼先扣住，flushLoads 才回 */
    hold = false;
    private _held: Array<() => void> = [];

    load = (path: string, _type: unknown, done?: (error: Error | null, asset: unknown) => void): void => {
        const cb = (done ?? _type) as (error: Error | null, asset: unknown) => void;
        if (!path.endsWith('/spriteFrame') || path.includes('.png')) { cb(new Error(path), null); return; }
        let asset = this.assets.get(path);
        if (!asset) {
            asset = { path, refs: 0, addRef() { this.refs++; }, decRef() { this.refs--; } };
            this.assets.set(path, asset);
        }
        const found = asset;
        if (this.hold) this._held.push(() => cb(null, found));
        else cb(null, found);
    };

    flushLoads(): void {
        this.hold = false;
        this._held.splice(0).forEach((run) => run());
    }

    /** ResourceManager 目前被借著幾份 */
    holders(): number {
        const map = (this.rm as unknown as { singleSpriteFrameHolders: Map<string, number> }).singleSpriteFrameHolders;
        return Array.from(map.values()).reduce((a, b) => a + b, 0);
    }

    engineRefs(): number {
        return Array.from(this.assets.values()).reduce((a, b) => a + b.refs, 0);
    }
}

async function settle(): Promise<void> {
    for (let i = 0; i < 6; i++) await new Promise<void>((resolve) => setImmediate(resolve));
}

async function withWorld(run: (world: World) => Promise<void>): Promise<void> {
    const world = new World();
    world.rm.loadJson = async <T>(): Promise<T> => { throw new Error('no json'); };
    const holder = ServiceLoader as unknown as { instance: unknown };
    const res = resources as unknown as { load: unknown };
    const oldInstance = holder.instance;
    const oldLoad = res.load;
    holder.instance = { resource: world.rm, session: { roster: [] } };
    res.load = world.load;
    try {
        await run(world);
    } finally {
        holder.instance = oldInstance;
        res.load = oldLoad;
    }
}

class FakeNode {
    isValid = true;
    active = true;
    name = 'n';
    parent: FakeNode | null = null;
    children: FakeNode[] = [];
    readonly components = new Map<unknown, unknown>();
    readonly paths = new Map<string, FakeNode>();
    private _handlers: Array<[string, () => void]> = [];
    on(event: string, handler: () => void): void { this._handlers.push([event, handler]); }
    off(): void { /* 測試不需要 */ }
    getComponent(type: unknown): unknown { return this.components.get(type) ?? null; }
    addComponent(type: unknown): unknown { const c = { node: this }; this.components.set(type, c); return c; }
    getChildByPath(path: string): FakeNode | null { return this.paths.get(path) ?? this.paths.get('*') ?? null; }
    getChildByName(): FakeNode | null { return null; }
    destroy(): void {
        this.isValid = false;
        this._handlers.filter(([event]) => event === 'node-destroyed').forEach(([, handler]) => handler());
    }
}

interface FakeSprite { node: FakeNode; isValid: boolean; spriteFrame: unknown }

function spriteNode(): { node: FakeNode; sprite: FakeSprite } {
    const node = new FakeNode();
    const sprite: FakeSprite = { node, isValid: true, spriteFrame: null };
    node.components.set(Sprite, sprite);
    return { node, sprite };
}

const PITCH = 100;
const VIEW_HEIGHT = 500;

function makeList(ids: readonly string[]) {
    const listNode = new FakeNode();
    let offset = 0;
    listNode.components.set(ScrollView, { getScrollOffset: () => ({ x: 0, y: offset }) });
    listNode.components.set(UITransform, { height: VIEW_HEIGHT });
    const root = new FakeNode();
    root.paths.set('*', listNode);
    const sprites: FakeSprite[] = [];
    const rows = ids.map((generalId) => {
        const { node: avatar, sprite } = spriteNode();
        sprites.push(sprite);
        const row = new FakeNode();
        row.paths.set('AvatarBox/Avatar', avatar);
        row.components.set(UITransform, { height: PITCH });
        return { row, generalId, requested: false };
    });
    const list = Object.create(GeneralListComposite.prototype) as Record<string, unknown>;
    Object.defineProperty(list, 'node', { value: root, configurable: true });
    list._avatarRows = rows;
    list._portrait = true;
    return {
        sprites,
        scrollTo(y: number): void { offset = y; (list as unknown as { _loadVisibleAvatars(): void })._loadVisibleAvatars(); },
        destroy(): void { rows.forEach(({ row }) => (row.paths.get('AvatarBox/Avatar') as FakeNode).destroy()); },
    };
}

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `gen-${i}`);

export function createAvatarReleaseSuite(): TestSuite {
    const suite = new TestSuite('AvatarRelease（武將頭像離開就還）');

    suite.test('大地圖戰事演出：換下一隊就還上一位主將的頭像，整層銷毀歸零', () => withWorld(async (world) => {
        // cc 替身的節點少了建圖用的幾支，這裡只補本測試走到的部分
        const proto = Node.prototype as unknown as Record<string, unknown>;
        const saved = ['addChild', 'removeAllChildren', 'setPosition', 'setScale', 'isValid'].map((key) => [key, Object.getOwnPropertyDescriptor(proto, key)] as const);
        type Tree = { children: Tree[]; parent: Tree | null };
        proto.addChild = function (this: Tree, child: Tree) { child.parent = this; this.children.push(child); };
        // 和引擎一樣只摘下、不銷毀
        proto.removeAllChildren = function (this: Tree) { this.children.splice(0).forEach((c) => { c.parent = null; }); };
        proto.setPosition = proto.setPosition ?? (() => undefined);
        proto.setScale = proto.setScale ?? (() => undefined);
        proto.isValid = true;
        const army = new Node('army');
        const layer = Object.create(WorldWarShowLayer.prototype) as Record<string, unknown> & { _buildArmy(s: unknown): void };
        layer._army = army;
        layer._head = null;
        layer._disposed = false;
        layer._buildArmy({ attackerId: 'a', officerId: 'gen-1' });
        await settle();
        assert.equals(1, world.holders());
        layer._buildArmy({ attackerId: 'a', officerId: 'gen-2' });
        await settle();
        assert.equals(1, world.holders());
        layer._buildArmy({ attackerId: 'a', officerId: null });
        await settle();
        assert.equals(0, world.holders());
        assert.equals(0, world.engineRefs());
        // 原本沒有的要刪掉，留一個 undefined 會蓋掉別的測試自己補的方法
        saved.forEach(([key, own]) => { if (own) Object.defineProperty(proto, key, own); else delete proto[key]; });
    }));

    suite.test('清單捲到底再捲回頂：借用數回到起點，看得到的圖仍有效', () => withWorld(async (world) => {
        const list = makeList(ids(40));
        list.scrollTo(0);
        await settle();
        const before = world.holders();
        assert.isTrue(before > 0 && before < 40, `起點 ${before}`);
        let peak = before;
        const bottom = 40 * PITCH - VIEW_HEIGHT;
        for (const y of [...Array.from({ length: bottom / PITCH }, (_, i) => (i + 1) * PITCH), ...Array.from({ length: bottom / PITCH }, (_, i) => bottom - (i + 1) * PITCH)]) {
            list.scrollTo(y);
            await settle();
            peak = Math.max(peak, world.holders());
        }
        const after = world.holders();
        console.log(`[AvatarRelease] 40 列捲一輪 借用數：前 ${before}／後 ${after}／最高 ${peak}`);
        assert.equals(before, after);
        assert.isTrue(peak < 40, `最高 ${peak}`);
        assert.equals(after, list.sprites.filter((s) => s.spriteFrame).length);
        assert.isTrue(list.sprites.every((s) => !s.spriteFrame || (s.spriteFrame as FakeAsset).refs === 1));
    }));

    suite.test('同一張兩處借：一處關閉，另一處仍有效；都關才放掉', () => withWorld(async (world) => {
        const a = makeList(ids(3));
        const b = makeList(ids(3));
        a.scrollTo(0);
        b.scrollTo(0);
        await settle();
        assert.equals(6, world.holders());
        a.destroy();
        assert.equals(3, world.holders());
        assert.isTrue(b.sprites.every((s) => (s.spriteFrame as FakeAsset).refs === 1), '另一處的圖不可被放掉');
        b.destroy();
        assert.equals(0, world.holders());
        assert.equals(0, world.engineRefs());
    }));

    suite.test('晚到的回應：節點已銷毀，載好當場還', () => withWorld(async (world) => {
        world.hold = true;
        const list = makeList(ids(3));
        list.scrollTo(0);
        await settle();
        list.destroy();
        for (let i = 0; i < 5; i++) { world.flushLoads(); await settle(); }
        assert.equals(0, world.holders());
        assert.equals(0, world.engineRefs());
        assert.isTrue(list.sprites.every((s) => !s.spriteFrame));
    }));

    suite.test('快速換人與關閉：只借最後一位，hide 後歸零', () => withWorld(async (world) => {
        const { sprite } = spriteNode();
        const view = Object.create(GeneralQuickViewComposite.prototype) as Record<string, unknown> & {
            _loadPortrait(id: string): Promise<void>; hide(): void;
        };
        view._templateBinder = { getSprite: () => sprite, setActives: () => undefined };
        view._portraitSeq = 0;
        view._data = null;
        void view._loadPortrait('gen-1');
        void view._loadPortrait('gen-2');
        await settle();
        assert.equals(1, world.holders());
        void view._loadPortrait('gen-3');
        await settle();
        assert.equals(1, world.holders());
        view.hide();
        assert.equals(0, world.holders());
        assert.equals(null, sprite.spriteFrame);
    }));

    suite.test('同一路徑同時載兩次：全還後引擎引用歸零', () => withWorld(async (world) => {
        world.hold = true;
        const one = world.rm.loadSpriteFrame('sprites/x');
        const two = world.rm.loadSpriteFrame('sprites/x');
        world.flushLoads();
        const [a, b] = await Promise.all([one, two]);
        world.rm.releaseSpriteFrame('sprites/x', a);
        world.rm.releaseSpriteFrame('sprites/x', b);
        assert.equals(0, world.holders());
        assert.equals(0, world.engineRefs());
    }));

    return suite;
}
