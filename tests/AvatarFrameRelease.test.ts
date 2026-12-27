/**
 * AvatarFrameRelease.test.ts — 頭像框持有記帳（學府離開貼圖未還）
 * 用真的 AvatarFrame 與 ResourceManager（只把 cc 的 resources.load 換成假資產），量它的持有數。
 */
import { Node, resources, Sprite } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { ServiceLoader } from '../assets/scripts/core/managers/ServiceLoader';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
import { AvatarFrame } from '../assets/scripts/ui/components/AvatarFrame';

class World {
    readonly rm = new ResourceManager();
    /** 開著時載圖回呼先扣住，flushLoads 才回 */
    hold = false;
    private _held: Array<() => void> = [];
    private readonly _assets = new Map<string, unknown>();

    load = (path: string, _type: unknown, done?: (error: Error | null, asset: unknown) => void): void => {
        const cb = (done ?? _type) as (error: Error | null, asset: unknown) => void;
        if (!path.endsWith('/spriteFrame') || path.includes('.png')) { cb(new Error(path), null); return; }
        let asset = this._assets.get(path);
        if (!asset) this._assets.set(path, asset = { path, addRef() {}, decRef() {} });
        const found = asset;
        if (this.hold) this._held.push(() => cb(null, found));
        else cb(null, found);
    };

    flushLoads(): void {
        this.hold = false;
        this._held.splice(0).forEach((run) => run());
    }

    /** 每張圖目前被借著幾份（只列還借著的） */
    held(): string[] {
        const map = (this.rm as unknown as { singleSpriteFrameHolders: Map<string, number> }).singleSpriteFrameHolders;
        const out: string[] = [];
        map.forEach((n, path) => { for (let i = 0; i < n; i++) out.push(path); });
        return out;
    }
}

async function settle(): Promise<void> {
    for (let i = 0; i < 6; i++) await new Promise<void>((resolve) => setImmediate(resolve));
}

/** 共用 cc 樁沒有頭像框建節點要用的幾樣，只在本檔測試期間補上，跑完還原 */
function patchCc(): () => void {
    const cc = require('cc');
    const proto = cc.Node.prototype as Record<string, unknown>;
    const added: Array<[Record<string, unknown>, string]> = [];
    const add = (target: Record<string, unknown>, key: string, value: unknown) => {
        if (key in target) return;
        target[key] = value;
        added.push([target, key]);
    };
    add(proto, 'addChild', function (this: { children: unknown[] }, child: { parent: unknown }) { child.parent = this; this.children.push(child); });
    add(proto, 'setPosition', () => undefined);
    add(proto, 'setScale', () => undefined);
    add(proto, 'isValid', true);
    add(cc, 'Mask', class { static Type = { GRAPHICS_ELLIPSE: 1 }; });
    add(cc.Color.prototype, 'fromHEX', function (this: unknown) { return this; });
    return () => added.forEach(([target, key]) => { delete target[key]; });
}

async function withFrame(run: (world: World, frame: AvatarFrame, face: () => Sprite, faceNode: () => Node) => Promise<void>): Promise<void> {
    const world = new World();
    world.rm.loadJson = async <T>(): Promise<T> => { throw new Error('no json'); };
    const holder = ServiceLoader as unknown as { instance: unknown };
    const res = resources as unknown as { load: unknown };
    const oldInstance = holder.instance;
    const oldLoad = res.load;
    holder.instance = { resource: world.rm, session: { roster: [] } };
    res.load = world.load;
    const unpatch = patchCc();
    try {
        const frame = new AvatarFrame(new Node('page'), 96);
        const faceNode = () => frame.node.getChildByName('Face')!.getChildByName('Avatar')!;
        await run(world, frame, () => faceNode().getComponent(Sprite)!, faceNode);
    } finally {
        holder.instance = oldInstance;
        res.load = oldLoad;
        unpatch();
    }
}

const view = (generalId: string | null) => ({ generalId, gender: '男' });
const only = (world: World, id: string): boolean => world.held().length === 1 && world.held()[0].includes(id);

export function createAvatarFrameReleaseSuite(): TestSuite {
    const suite = new TestSuite('AvatarFrameRelease (頭像框持有記帳)');

    suite.test('載入一次後收起，持有歸零', () => withFrame(async (world, frame, face) => {
        frame.render(view('lu_bu'));
        await settle();
        assert.isTrue(only(world, 'lu_bu') && !!face().spriteFrame, world.held().join());
        frame.clear();
        assert.equals(0, world.held().length);
        assert.isTrue(!face().spriteFrame);
        frame.clear();
        assert.equals(0, world.held().length);
    }));

    suite.test('同一武將重複重繪不累加持有（含載入中重繪）', () => withFrame(async (world, frame) => {
        world.hold = true;
        for (let i = 0; i < 3; i++) frame.render(view('lu_bu'));
        await settle();
        world.flushLoads();
        await settle();
        for (let i = 0; i < 5; i++) { frame.render(view('lu_bu')); await settle(); }
        assert.isTrue(only(world, 'lu_bu'), world.held().join());
    }));

    suite.test('換人時舊圖先歸還（新圖還沒載完就已經還）', () => withFrame(async (world, frame, face) => {
        frame.render(view('lu_bu'));
        await settle();
        world.hold = true;
        frame.render(view('cao_cao'));
        assert.equals(0, world.held().length, '舊頭像應立即歸還');
        assert.isTrue(!face().spriteFrame);
        await settle();
        world.flushLoads();
        await settle();
        assert.isTrue(only(world, 'cao_cao'), world.held().join());
    }));

    suite.test('載入中換人：晚到的舊結果當場還，不貼錯人', () => withFrame(async (world, frame, face) => {
        world.hold = true;
        frame.render(view('lu_bu'));
        frame.render(view('cao_cao'));
        await settle();
        world.flushLoads();
        await settle();
        assert.isTrue(only(world, 'cao_cao'), world.held().join());
        assert.isTrue(!!face().spriteFrame);
    }));

    suite.test('載入中收起或清成空位：載完即還、不貼上', () => withFrame(async (world, frame, face) => {
        for (const stop of [() => frame.clear(), () => frame.render(view(null))]) {
            world.hold = true;
            frame.render(view('lu_bu'));
            await settle();
            stop();
            world.flushLoads();
            await settle();
            assert.equals(0, world.held().length);
            assert.isTrue(!face().spriteFrame);
        }
    }));

    suite.test('離開頁面（節點銷毀）歸還', () => withFrame(async (world, frame, _face, faceNode) => {
        frame.render(view('lu_bu'));
        await settle();
        faceNode().emit(Node.EventType.NODE_DESTROYED);
        assert.equals(0, world.held().length);
    }));

    return suite;
}
