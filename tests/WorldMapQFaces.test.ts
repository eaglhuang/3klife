/**
 * WorldMapQFaces.test.ts — 君主 Q 頭快取淘汰（PROG-2-12374）
 * 鎖住：9 位君主同時在畫面（超過 MAX_LORD_CACHE）時，還在用的圖不被銷毀；過了保護期才補清；dispose 全清。
 */
import { SpriteFrame, Texture2D, resources } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { WorldMapFaces, LORD_FACE_IDS, MAX_LORD_CACHE } from '../assets/scripts/ui/world/anim/WorldMapQFaces';

class FakeFaces extends WorldMapFaces {
    public released: string[] = [];
    public images: Record<string, { destroyed: boolean }> = {};
    protected _loadImage(id: string, cb: (err: unknown, img: any) => void): void { cb(null, { id }); }
    protected _releaseImage(id: string): void { this.released.push(id); }
}

/** SpriteFrame 在測試 stub 是空類別：補上 destroy 計數（只計 SpriteFrame；Texture2D 另補空 destroy） */
function trackDestroy(_f: FakeFaces): { destroyedCount: () => number } {
    let n = 0;
    (SpriteFrame as any).prototype.destroy = function () { n++; };
    (Texture2D as any).prototype.destroy = function () { /* stub */ };
    return { destroyedCount: () => n };
}

/**
 * 仿引擎的資產：refCount 歸零才銷毀；resources.release 不看 refCount 直接銷毀（bundle.ts release → tryRelease(asset, true)）；
 * 銷毀後 _nativeData 為 null，讀 width 會丟「Cannot read properties of null (reading 'width')」（image-asset.ts get width）。
 */
class EngineLikeImage {
    private _nativeData: { width: number } | null = { width: 256 };
    private _ref = 0;
    addRef(): this { this._ref++; return this; }
    decRef(): this { if (--this._ref <= 0) this.destroy(); return this; }
    destroy(): void { this._nativeData = null; }
    get width(): number { return this._nativeData!.width; }
}

/** 換掉 cc.resources 的 load／release；回傳還原函式。pending＝true 時回呼先排著，由 flush() 一次送出 */
function installEngineResources(pending = false): { flush: () => void; loads: () => number; restore: () => void } {
    const target = resources as any;
    const old = { load: target.load, release: target.release };
    const cache = new Map<string, EngineLikeImage>();
    const queue: (() => void)[] = [];
    let loads = 0;
    target.load = (path: string, _type: unknown, cb: (err: unknown, img: unknown) => void): void => {
        loads++;
        if (!cache.has(path)) cache.set(path, new EngineLikeImage());
        const img = cache.get(path);
        if (pending) queue.push(() => cb(null, img)); else cb(null, img);
    };
    target.release = (path: string): void => { cache.get(path)?.destroy(); cache.delete(path); };
    return {
        flush: () => { queue.splice(0).forEach((fn) => fn()); },
        loads: () => loads,
        restore: () => { target.load = old.load; target.release = old.release; },
    };
}

/** 動態圖集打包時引擎會讀的那一步：frame.texture.image.width（atlas.ts drawTextureAt） */
function packWidth(frame: unknown): number {
    return (frame as { texture: { image: { width: number } } }).texture.image.width;
}

export function createWorldMapQFacesSuite(): TestSuite {
    const suite = new TestSuite('WorldMapQFaces (淘汰不銷毀還掛著的圖)');
    const nine = LORD_FACE_IDS.slice(0, MAX_LORD_CACHE + 1);

    suite.test('9 位君主都掛在畫面：載入第 10 張也一顆都不銷毀（不論掛多久）', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        const owners = nine.map(() => ({}));
        nine.forEach((id, i) => { f.frameFor(id, false, owners[i]); });
        f.frameFor(LORD_FACE_IDS[MAX_LORD_CACHE + 1], false, {});
        assert.equals(0, d.destroyedCount());
        assert.equals(0, f.released.length);
        nine.forEach((id) => assert.isTrue(f.frameFor(id) !== null, `${id} 仍可取`));
    });

    suite.test('全部歸還後：下一次載入把數量補清回上限', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        const owners = nine.map(() => ({}));
        nine.forEach((id, i) => f.frameFor(id, false, owners[i]));
        owners.forEach((o) => f.releaseOwner(o));
        f.frameFor(LORD_FACE_IDS[MAX_LORD_CACHE + 1]);
        const lordSlots = [...(f as any)._slots.keys()].filter((k: string) => !['cao_cao', 'liu_bei'].includes(k)).length;
        assert.isTrue(lordSlots <= MAX_LORD_CACHE, `君主臉 ${lordSlots} 應 ≤ ${MAX_LORD_CACHE}`);
        assert.isTrue(d.destroyedCount() >= 2);
        assert.equals(d.destroyedCount(), f.released.length);
    });

    suite.test('只歸還部分：還有人用的那幾張不被清', () => {
        const f = new FakeFaces();
        trackDestroy(f);
        const owners = nine.map(() => ({}));
        nine.forEach((id, i) => f.frameFor(id, false, owners[i]));
        owners.slice(0, 5).forEach((o) => f.releaseOwner(o));
        f.frameFor(LORD_FACE_IDS[MAX_LORD_CACHE + 1]);
        const slots = (f as any)._slots as Map<string, unknown>;
        nine.slice(5).forEach((id) => assert.isTrue(slots.has(id), `${id} 還有人用，不可被清`));
    });

    suite.test('同一使用者換臉會自動歸還舊的；dispose 全清', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        const o = {};
        f.frameFor(nine[0], false, o);
        f.frameFor(nine[1], false, o);
        const slots = (f as any)._slots as Map<string, any>;
        assert.equals(0, slots.get(nine[0]).holders.size);
        assert.equals(1, slots.get(nine[1]).holders.size);
        f.dispose();
        assert.isTrue(d.destroyedCount() >= 2);
    });

    suite.test('SeasonShowLayer 一輪建 5 組（10 顆頭、10 位不同君主）：每顆頭掛著的臉都沒被銷毀', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        // 同 SeasonShowLayer._spawnHeads：每組兩側各一顆頭，每顆頭 frameFor(sideId, false, head)
        const lords = LORD_FACE_IDS.slice(0, 10);
        const heads = lords.map(() => ({}));
        lords.forEach((id, i) => { f.frameFor(id, false, heads[i]); });
        assert.equals(0, d.destroyedCount());
        lords.forEach((id) => assert.isTrue(((f as any)._slots as Map<string, any>).has(id), `${id} 還在`));
        // 收場：全部頭還池
        heads.forEach((h) => f.releaseOwner(h));
        f.frameFor(LORD_FACE_IDS[10], false, {});
        assert.isTrue(d.destroyedCount() > 0, '全部歸還後才清');
    });

    suite.test('兩份快取共用同一張圖：一邊淘汰或 dispose，另一邊的圖仍可打進動態圖集（PROG-2-12443）', () => {
        trackDestroy(new FakeFaces());
        const env = installEngineResources();
        try {
            const anim = new WorldMapFaces();
            const show = new WorldMapFaces();
            const head = {};
            const shown = anim.frameFor(LORD_FACE_IDS[0], false, head);
            assert.equals(256, packWidth(shown));
            show.prefetch(LORD_FACE_IDS.slice(0, MAX_LORD_CACHE));
            show.prefetch([LORD_FACE_IDS[MAX_LORD_CACHE]]); // 淘汰 show 這邊的第一張
            assert.isFalse(((show as any)._slots as Map<string, unknown>).has(LORD_FACE_IDS[0]));
            assert.equals(256, packWidth(shown), '另一份快取還在用，圖不可被銷毀');
            show.dispose();
            assert.equals(256, packWidth(shown));
            const img = (shown as any).texture.image;
            anim.dispose();
            assert.throws(() => img.width); // 最後一個使用者歸還後才真正卸載
        } finally {
            env.restore();
        }
    });

    suite.test('君主多於上限且都還在載入：不互相擠掉、不重複載入，載好後每張都可用（PROG-2-12443）', () => {
        trackDestroy(new FakeFaces());
        const env = installEngineResources(true);
        try {
            const f = new WorldMapFaces();
            const lords = LORD_FACE_IDS.slice(0, MAX_LORD_CACHE + 3);
            f.prefetch(lords);
            for (let i = 0; i < 10; i++) lords.forEach((id) => f.settled(id)); // 演出前每幀等臉
            assert.equals(lords.length + 2, env.loads(), '每張只載一次（加兩張代替臉）');
            env.flush();
            lords.forEach((id) => assert.equals(256, packWidth(f.frameFor(id, false, {})), id));
        } finally {
            env.restore();
        }
    });

    return suite;
}
