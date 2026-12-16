/**
 * WorldMapQFaces.test.ts — 君主 Q 頭快取淘汰（PROG-2-12374）
 * 鎖住：9 位君主同時在畫面（超過 MAX_LORD_CACHE）時，還在用的圖不被銷毀；過了保護期才補清；dispose 全清。
 */
import { SpriteFrame, Texture2D } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { WorldMapFaces, LORD_FACE_IDS, MAX_LORD_CACHE, FACE_IN_USE_MS } from '../assets/scripts/ui/world/anim/WorldMapQFaces';

class FakeFaces extends WorldMapFaces {
    public t = 0;
    public released: string[] = [];
    public images: Record<string, { destroyed: boolean }> = {};
    protected _now(): number { return this.t; }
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

export function createWorldMapQFacesSuite(): TestSuite {
    const suite = new TestSuite('WorldMapQFaces (淘汰不銷毀還在用的圖)');

    suite.test('9 位君主同時取用：一顆都不銷毀', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        const ids = LORD_FACE_IDS.slice(0, MAX_LORD_CACHE + 1);
        ids.forEach((id, i) => { f.t = i * 100; f.frameFor(id); });
        assert.equals(0, d.destroyedCount());
        assert.equals(0, f.released.length);
        ids.forEach((id) => assert.isTrue(f.frameFor(id) !== null, `${id} 仍可取`));
    });

    suite.test('過了保護期：下一次載入補清最久沒用的，回到上限內', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        const ids = LORD_FACE_IDS.slice(0, MAX_LORD_CACHE + 1);
        ids.forEach((id, i) => { f.t = i * 100; f.frameFor(id); });
        f.t = FACE_IN_USE_MS + 10_000;
        f.frameFor(LORD_FACE_IDS[MAX_LORD_CACHE + 1]);
        assert.isTrue(d.destroyedCount() >= 2, '至少清掉超量的幾顆');
        assert.equals(d.destroyedCount(), f.released.length);
    });

    suite.test('dispose 全清', () => {
        const f = new FakeFaces();
        const d = trackDestroy(f);
        LORD_FACE_IDS.slice(0, 3).forEach((id) => f.frameFor(id));
        f.dispose();
        assert.isTrue(d.destroyedCount() >= 3);
    });

    return suite;
}
