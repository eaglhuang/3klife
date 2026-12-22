/**
 * LifeRotateTextureRelease.test.ts — 轉向 10 次，畫面上沒有節點用到已銷毀的圖（PROG-2-12761）
 *
 * 武將頭像只有貼圖、沒有 SpriteFrame：資源管理員自己包一層。它若沒登記持有，頭像欄借了再還，
 * 貼圖就被銷毀，大廳與店門清單還在畫同一張 → 引擎讀 sampler.hash 失敗，主迴圈停住、整個畫面變黑。
 */
import { assert, TestSuite } from './TestRunner';
import * as cc from 'cc';
import * as fs from 'fs';
import * as path from 'path';
import { ResourceManager } from '../assets/scripts/core/systems/ResourceManager';
import { LifeVenueRosterRailView } from '../assets/scripts/ui/life/cocos/LifeVenueRosterRailView';
import { shopRosterScreen } from '../assets/scripts/ui/coreux/ShopRosterLayout';

/* eslint-disable @typescript-eslint/no-explicit-any */
const LIFE_DIR = path.resolve(__dirname, '../assets/scripts/ui/life');

/** 仿引擎的借還規則：計數歸零排進佇列，flush（下一輪）才真的銷毀 */
class FakeTexture {
    static pending = new Set<FakeTexture>();
    refCount = 0; isValid = true; width = 64; height = 64;
    constructor(readonly key = '') {}
    addRef(): this { this.refCount++; return this; }
    decRef(auto = true): this { this.refCount--; if (auto) FakeTexture.pending.add(this); return this; }
    reset(): void { /* 白貼圖用 */ }
    uploadData(): void { /* 白貼圖用 */ }
}
class FakeFrame {
    isValid = true; texture: FakeTexture | null = null;
    addRef(): this { return this; }
    decRef(): this { return this; }
    destroy(): void { this.isValid = false; }
}
class FakeNode {
    static EventType = { TOUCH_START: 'a', TOUCH_MOVE: 'b', TOUCH_END: 'c', TOUCH_CANCEL: 'd', NODE_DESTROYED: 'e', SIZE_CHANGED: 'f' };
    children: FakeNode[] = []; parent: FakeNode | null = null; active = true; isValid = true; layer = 0;
    comps = new Map<any, any>();
    constructor(readonly name = '') {}
    addChild(n: FakeNode): void { n.parent = this; this.children.push(n); }
    addComponent(C: any): any { const c = new C(); c.node = this; this.comps.set(C, c); return c; }
    getComponent(C: any): any { return this.comps.get(C) ?? null; }
    getChildByName(name: string): FakeNode | null { return this.children.find((c) => c.name === name) ?? null; }
    setPosition(): void { /* 不驗位置 */ }
    setScale(): void { /* 不驗縮放 */ }
    setSiblingIndex(): void { /* 不驗順序 */ }
    on(): void { /* 不驗點擊 */ }
    once(): void { /* 不驗點擊 */ }
    destroy(): void { this.isValid = false; }
}
class FakeUi { width = 0; height = 0; setContentSize(w: number, h: number): void { this.width = w; this.height = h; } setAnchorPoint(): void { /* 略 */ } }

function flush(store: Map<string, FakeTexture>): void {
    FakeTexture.pending.forEach((t) => {
        if (t.refCount > 0) return;
        t.isValid = false;
        store.delete(t.key);
    });
    FakeTexture.pending.clear();
}

/** 走訪看得到的節點，回傳用到壞圖的節點名 */
function brokenDraws(root: FakeNode): string[] {
    if (!root.active) return [];
    const f = root.getComponent((cc as any).Sprite)?.spriteFrame as FakeFrame | null | undefined;
    const bad = f && (!f.isValid || !f.texture?.isValid) ? [root.name] : [];
    return root.children.reduce((all, c) => all.concat(brokenDraws(c)), bad);
}

async function withFakeEngine(run: (store: Map<string, FakeTexture>) => Promise<void>): Promise<void> {
    const mod = cc as any;
    const keep: Record<string, any> = { Node: mod.Node, Texture2D: mod.Texture2D, SpriteFrame: mod.SpriteFrame, UITransform: mod.UITransform, load: mod.resources.load };
    const store = new Map<string, FakeTexture>();
    (FakeTexture as any).PixelFormat = { RGBA8888: 0 };
    mod.Node = FakeNode; mod.Texture2D = FakeTexture; mod.SpriteFrame = FakeFrame; mod.UITransform = FakeUi;
    mod.resources.load = (p: string, type: any, cb: (e: Error | null, a?: unknown) => void): void => {
        // 頭像的 meta 只有 texture：要 SpriteFrame 一律失敗，資源管理員會改走貼圖
        if (type !== FakeTexture || !p.endsWith('/texture')) { cb(new Error('no asset')); return; }
        let t = store.get(p);
        if (!t) { t = new FakeTexture(p); store.set(p, t); }
        cb(null, t);
    };
    try { await run(store); } finally {
        mod.Node = keep.Node; mod.Texture2D = keep.Texture2D; mod.SpriteFrame = keep.SpriteFrame; mod.UITransform = keep.UITransform;
        mod.resources.load = keep.load;
    }
}

export function createLifeRotateTextureReleaseSuite(): TestSuite {
    const suite = new TestSuite('轉向後不畫已銷毀的圖（PROG-2-12761）');

    suite.test('直橫切換 10 次：頭像欄與別的畫面共用同一批頭像，沒有節點用到壞圖', async () => {
        await withFakeEngine(async (store) => {
            const rm = new ResourceManager();
            const root = new FakeNode('Root');
            const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
            const base = (id: string): string => `sprites/generals/avatars/${id}_avatar`;
            // 大廳／店門清單／劇情頁：經資源管理員拿同一批頭像
            for (const id of ids) {
                const n = new FakeNode(`Lobby_${id}`);
                n.addComponent((cc as any).Sprite).spriteFrame = await rm.loadSpriteFrame(base(id));
                root.addChild(n);
            }
            const rail = new LifeVenueRosterRailView(root as any);
            const items = ids.map((id) => ({ id, name: id, avatarPath: `${base(id)}/texture` }));
            let released = 0;
            for (let i = 0; i < 10; i++) {
                const portrait = i % 2 === 0;
                rail.show(items, portrait ? { w: 1080, h: 2337, portrait } : { w: 1688, h: 780, portrait, topFrac: 0.34 }, () => undefined);
                released += FakeTexture.pending.size;
                assert.equals('', brokenDraws(root).join(','), `第 ${i + 1} 次轉向，釋放前`);
                flush(store);
                assert.equals('', brokenDraws(root).join(','), `第 ${i + 1} 次轉向，釋放後`);
            }
            assert.isTrue(released > 0, '這個情境必須真的有還圖，否則沒測到');
            rail.destroy();
            flush(store);
            assert.equals('', brokenDraws(root).join(','), '離開生活圈後，大廳的頭像還在');
        });
    });

    /** 大街店門確認頁開著轉向：頁面用真的排版，轉向時清掉大頭照再向資源管理員重拿（同 UxPainter 的做法） */
    async function rotateShopDoor(hold: boolean): Promise<string[]> {
        const bad: string[] = [];
        await withFakeEngine(async (store) => {
            const rm = new ResourceManager();
            if (!hold) (rm as any).holdWrappedTexture = () => undefined; // 對照組：修正前的行為
            const root = new FakeNode('Root');
            const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
            const base = (id: string): string => `sprites/generals/avatars/${id}_avatar`;
            const rail = new LifeVenueRosterRailView(root as any);
            const items = ids.map((id) => ({ id, name: id, avatarPath: `${base(id)}/texture` }));
            // 店裡坐著的是頭像欄後段的人：直式看得到、橫式格數變少就被還掉
            const view = { bg: 'life/scenes/mkt_tavern', shopName: '店', sub: '', rows: ['d', 'e', 'f'].map((id) => ({ id, name: id, activity: null })), keeperLine: '', keeperSurname: '店', more: () => '', idle: '', enterLabel: '', leaveLabel: '' };
            const heads = new Map<string, FakeNode>();
            for (let i = 0; i < 10; i++) {
                const portrait = i % 2 === 0;
                const size = portrait ? { w: 1080, h: 2337 } : { w: 1688, h: 780 };
                rail.show(items, portrait ? { ...size, portrait } : { ...size, portrait, topFrac: 0.34 }, () => undefined);
                heads.forEach((n) => { n.active = false; n.getComponent((cc as any).Sprite).spriteFrame = null; });
                flush(store);
                const wanted = shopRosterScreen(size.w, size.h, view).items.filter((x) => x.k === 'head') as Array<{ id: string }>;
                assert.isTrue(wanted.length > 0, '店門頁要真的有大頭照');
                for (const { id } of wanted) {
                    let n = heads.get(id);
                    if (!n) { n = new FakeNode(`Head_${id}`); n.addComponent((cc as any).Sprite); root.addChild(n); heads.set(id, n); }
                    n.active = true;
                    n.getComponent((cc as any).Sprite).spriteFrame = await rm.loadSpriteFrame(base(id));
                }
                brokenDraws(root).forEach((name) => bad.push(`${i + 1}${portrait ? '橫轉直' : '直轉橫'}:${name}`));
            }
            rail.destroy();
        });
        return bad;
    }

    suite.test('店門確認頁開著直橫切換 10 次：清單大頭照都是好圖', async () => {
        assert.equals('', (await rotateShopDoor(true)).join(','));
    });

    suite.test('對照組：資源管理員不登記持有時，第一次直轉橫就用到壞圖', async () => {
        const bad = await rotateShopDoor(false);
        assert.isTrue((bad[0] ?? '').startsWith('2直轉橫'), `實際：${bad.join(',')}`);
    });

    suite.test('資源管理員全部歸還後，不再持有貼圖', async () => {
        await withFakeEngine(async (store) => {
            const rm = new ResourceManager();
            await rm.loadSpriteFrame('sprites/generals/avatars/a_avatar');
            await rm.loadSpriteFrame('sprites/generals/avatars/a_avatar');
            const tex = Array.from(store.values())[0];
            assert.equals(1, tex.refCount);
            rm.releaseAsset('sprites/generals/avatars/a_avatar');
            assert.equals(1, tex.refCount, '還有一位使用者');
            rm.releaseAsset('sprites/generals/avatars/a_avatar');
            assert.equals(0, tex.refCount);
        });
    });

    suite.test('生活圈畫面不用 resources.release：它不看引用計數，會銷毀別人正在畫的圖', () => {
        const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).reduce<string[]>((all, e) =>
            all.concat(e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []), []);
        const bad = walk(LIFE_DIR).filter((f) => /resources\.release\(/.test(fs.readFileSync(f, 'utf8').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '')));
        assert.equals('', bad.map((f) => path.basename(f)).join(','));
    });

    return suite;
}
