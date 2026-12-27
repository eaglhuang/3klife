/**
 * GradientBackground 漸層貼圖引用計數：相同參數共用一張、節點銷毀時歸還、無人使用即銷毀貼圖與 SpriteFrame。
 * 背景：戰鬥「再來一場」每場多約 3.9MB，原因是舊版 idle 預算內的未用貼圖不銷毀，重建 UI 時一直累積。
 */
import { Color, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import {
    GradientBackground,
    clearGradientCacheForTest,
    gradientCacheSizeForTest,
} from '../assets/scripts/ui/components/GradientBackground';
import { TestSuite, assert } from './TestRunner';

interface Counters {
    uploads: number;
    textureDestroys: number;
    frameDestroys: number;
}

function prepare(): Counters {
    clearGradientCacheForTest();
    const counters: Counters = { uploads: 0, textureDestroys: 0, frameDestroys: 0 };
    const spriteStatics = Sprite as any;
    spriteStatics.SizeMode = spriteStatics.SizeMode ?? { CUSTOM: 0 };
    spriteStatics.Type = spriteStatics.Type ?? { SIMPLE: 0, SLICED: 1 };
    const textureStatics = Texture2D as any;
    textureStatics.PixelFormat = textureStatics.PixelFormat ?? { RGBA8888: 0 };
    textureStatics.prototype.reset = () => undefined;
    textureStatics.prototype.uploadData = () => { counters.uploads += 1; };
    textureStatics.prototype.destroy = () => { counters.textureDestroys += 1; return true; };
    (SpriteFrame as any).prototype.destroy = () => { counters.frameDestroys += 1; return true; };
    return counters;
}

/** 活著的貼圖數 = 算過的次數 − 已銷毀的次數（每次算圖都會建一張 Texture2D 與一個 SpriteFrame） */
function liveTextures(c: Counters): number {
    return c.uploads - c.textureDestroys;
}

function make(width: number, height: number): { gradient: GradientBackground; sprite: Sprite } {
    const sprite = new Sprite();
    sprite.color = new Color(255, 255, 255, 255);
    const transform = { width, height };
    const gradient = new GradientBackground();
    (gradient as any).node = { on: () => undefined, off: () => undefined };
    (gradient as any).getComponent = (type: unknown) => (type === Sprite ? sprite : type === UITransform ? transform : null);
    return { gradient, sprite };
}

const RED = new Color(255, 0, 0, 255);
const BLUE = new Color(0, 0, 255, 255);
const STOPS = [{ color: RED, offset: 0 }, { color: BLUE, offset: 1 }];

export function createGradientBackgroundRefCountSuite(): TestSuite {
    const suite = new TestSuite('GradientBackgroundRefCount (漸層貼圖引用計數)');

    suite.test('同一漸層重建 50 次，貼圖數不增加（舊節點銷毀、新節點建立）', () => {
        const c = prepare();
        const first = make(300, 120);
        first.gradient.setLinearGradient(90, STOPS, { cornerRadius: 8 });
        assert.equals(liveTextures(c), 1, '第一次只有一張');
        let previous = first;
        for (let i = 0; i < 50; i += 1) {
            const next = make(300, 120);
            next.gradient.setLinearGradient(90, STOPS, { cornerRadius: 8 });
            previous.gradient.onDestroy();
            previous = next;
        }
        assert.equals(c.uploads, 1, '整個過程只算一次圖');
        assert.equals(liveTextures(c), 1, '貼圖數維持 1');
        assert.equals(gradientCacheSizeForTest(), 1, '快取只剩一筆');
    });

    suite.test('同一漸層的多個節點全部銷毀後，貼圖與快取都歸零', () => {
        const c = prepare();
        const nodes = Array.from({ length: 50 }, () => make(200, 80));
        for (const node of nodes) node.gradient.setLinearGradient(180, STOPS, { cornerRadius: 12 });
        assert.equals(liveTextures(c), 1, '共用一張');
        for (const node of nodes) node.gradient.onDestroy();
        assert.equals(gradientCacheSizeForTest(), 0, '快取歸零');
        assert.equals(liveTextures(c), 0, 'Texture2D 全部銷毀');
        assert.equals(c.frameDestroys, c.uploads, 'SpriteFrame 也全部銷毀');
    });

    suite.test('不同參數各自一張：顏色、尺寸、圓角、方向任一不同就不共用', () => {
        const c = prepare();
        const a = make(300, 120);
        const b = make(300, 120);
        const d = make(301, 120);
        const e = make(300, 120);
        const f = make(300, 120);
        a.gradient.setLinearGradient(90, STOPS, { cornerRadius: 8 });
        b.gradient.setLinearGradient(90, [{ color: RED, offset: 0 }, { color: RED, offset: 1 }], { cornerRadius: 8 });
        d.gradient.setLinearGradient(90, STOPS, { cornerRadius: 8 });
        e.gradient.setLinearGradient(90, STOPS, { cornerRadius: 9 });
        f.gradient.setLinearGradient(45, STOPS, { cornerRadius: 8 });
        assert.equals(gradientCacheSizeForTest(), 5, '五組參數五張');
        assert.equals(liveTextures(c), 5, '五張貼圖');
        for (const node of [a, b, d, e, f]) node.gradient.onDestroy();
        assert.equals(liveTextures(c), 0, '全部歸還後為 0');
    });

    suite.test('參數改變時歸還舊貼圖；舊貼圖沒人用就銷毀', () => {
        const c = prepare();
        const { gradient, sprite } = make(160, 160);
        gradient.setLinearGradient(180, STOPS, { cornerRadius: 6 });
        const first = sprite.spriteFrame;
        gradient.setLinearGradient(90, STOPS, { cornerRadius: 6 });
        assert.equals(liveTextures(c), 1, '舊的已銷毀，只剩新的');
        assert.notEquals(sprite.spriteFrame, first, '換成新圖');
        gradient.onDestroy();
        assert.equals(liveTextures(c), 0, '節點銷毀後歸零');
    });

    suite.test('同一元件重複 onDestroy 不會重複銷毀，也不會把別人的使用數扣成負的', () => {
        const c = prepare();
        const keep = make(120, 60);
        keep.gradient.setLinearGradient(180, STOPS, { cornerRadius: 4 });
        const gone = make(120, 60);
        gone.gradient.setLinearGradient(180, STOPS, { cornerRadius: 4 });
        gone.gradient.onDestroy();
        gone.gradient.onDestroy();
        assert.equals(liveTextures(c), 1, '還有 keep 在用，貼圖仍在');
        assert.equals(keep.sprite.spriteFrame instanceof SpriteFrame, true, 'keep 的圖沒被誤銷毀');
        keep.gradient.onDestroy();
        assert.equals(liveTextures(c), 0, '最後一個歸還後為 0');
    });

    return suite;
}
