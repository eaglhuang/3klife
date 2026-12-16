/**
 * WorldMapQFaces.test.ts — 君主 Q 頭快取淘汰（PROG-2-12374）
 * 鎖住：9 位君主同時在畫面（超過 MAX_LORD_CACHE）時，還在用的圖不被銷毀；過了保護期才補清；dispose 全清。
 */
import { SpriteFrame, Texture2D } from 'cc';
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

    return suite;
}
