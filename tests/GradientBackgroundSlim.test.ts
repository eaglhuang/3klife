/**
 * GradientBackgroundSlim — 直向漸層窄貼圖＋九宮格橫向拉伸（PROG-2-12785 記憶體減重）
 * 寬度不同的元件共用同一張窄貼圖；斜向、放射、寬度不足的元件仍走舊畫法。
 */
import { Color, Sprite, SpriteFrame, Texture2D, UITransform } from 'cc';
import {
    GradientBackground,
    clearGradientCacheForTest,
    gradientCacheSizeForTest,
} from '../assets/scripts/ui/components/GradientBackground';
import { TestSuite, assert } from './TestRunner';

function prepare(): { uploads: Uint8Array[] } {
    clearGradientCacheForTest();
    const uploads: Uint8Array[] = [];
    const spriteStatics = Sprite as any;
    spriteStatics.SizeMode = spriteStatics.SizeMode ?? { CUSTOM: 0 };
    spriteStatics.Type = spriteStatics.Type ?? { SIMPLE: 0, SLICED: 1 };
    const textureStatics = Texture2D as any;
    textureStatics.PixelFormat = textureStatics.PixelFormat ?? { RGBA8888: 0 };
    textureStatics.prototype.reset = () => undefined;
    textureStatics.prototype.uploadData = (data: Uint8Array) => { uploads.push(data); };
    return { uploads };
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

export function createGradientBackgroundSlimSuite(): TestSuite {
    const suite = new TestSuite('GradientBackgroundSlim (漸層窄貼圖 PROG-2-12785)');

    suite.test('直向圓角漸層：寬度不同的兩個節點共用同一張窄貼圖', () => {
        const { uploads } = prepare();
        const a = make(300, 120);
        const b = make(180, 120);
        a.gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        const count = uploads.length;
        b.gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        assert.equals(uploads.length, count, '第二個寬度命中快取，不再上傳');
        assert.equals(a.sprite.spriteFrame, b.sprite.spriteFrame, '共用 SpriteFrame');
        assert.equals(a.sprite.type, Sprite.Type.SLICED, '使用九宮格');
    });

    suite.test('九宮格 inset：左右為圓角半徑加 2 像素，上下為 0；貼圖寬 = 左 + 中間 2 + 右', () => {
        const { uploads } = prepare();
        const { gradient, sprite } = make(300, 120);
        gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        const frame = sprite.spriteFrame as SpriteFrame;
        assert.equals(frame.insetLeft, 10, '左 inset = ceil(8) + 2');
        assert.equals(frame.insetRight, 10, '右 inset = ceil(8) + 2');
        assert.equals(frame.insetTop, 0, '上 inset 為 0');
        assert.equals(frame.insetBottom, 0, '下 inset 為 0');
        const data = uploads[uploads.length - 1];
        assert.equals(data.length / 4, 22 * 120, '貼圖 22 × 120 像素（不隨元件寬度變）');
    });

    suite.test('邊框：左右保留區涵蓋邊框寬度；外緣像素取邊框色', () => {
        const { uploads } = prepare();
        const { gradient, sprite } = make(200, 80);
        const GREEN = new Color(0, 255, 0, 255);
        gradient.setLinearGradient(180, [{ color: RED, offset: 0 }, { color: RED, offset: 1 }], { borderWidth: 6, borderColor: GREEN });
        const frame = sprite.spriteFrame as SpriteFrame;
        assert.equals(frame.insetLeft, 8, '左 inset = 邊框 6 + 2');
        assert.equals(frame.insetRight, 8, '右 inset = 邊框 6 + 2');
        const data = uploads[uploads.length - 1];
        const width = data.length / 4 / 80;
        const midRow = 40 * width * 4;
        assert.equals(data[midRow + 1], 255, '左緣取邊框綠');
        assert.equals(data[midRow], 0, '左緣沒有紅');
        const centerColumn = 8;
        assert.equals(data[midRow + centerColumn * 4], 255, '中間取填色紅');
    });

    suite.test('圓角：左上角外側透明、保留區內側不透明', () => {
        const { uploads } = prepare();
        const { gradient } = make(120, 100);
        gradient.setLinearGradient(180, STOPS, { cornerRadius: 30 });
        const data = uploads[uploads.length - 1];
        const width = data.length / 4 / 100;
        assert.equals(data[3], 0, '左上角像素透明');
        const innerRow = 50 * width * 4;
        assert.equals(data[innerRow + 3], 255, '中間列的左保留區內側不透明');
    });

    suite.test('歸還計數：兩個共用節點都銷毀後快取清空；只銷毀一個時仍保留一張', () => {
        prepare();
        const a = make(300, 120);
        const b = make(180, 120);
        a.gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        b.gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        assert.equals(gradientCacheSizeForTest(), 1, '兩節點共用一張');
        a.gradient.onDestroy();
        assert.equals(gradientCacheSizeForTest(), 1, '仍有一個使用者，不銷毀');
        b.gradient.onDestroy();
        assert.equals(gradientCacheSizeForTest(), 0, '無人使用，快取清空');
    });

    suite.test('寬度不同但圓角不同：不共用', () => {
        prepare();
        const a = make(300, 120);
        const b = make(300, 120);
        a.gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        b.gradient.setLinearGradient(180, STOPS, { cornerRadius: 12 });
        assert.notEquals(a.sprite.spriteFrame, b.sprite.spriteFrame, '參數不同換圖');
    });

    suite.test('斜向（90 度）漸層不受影響：仍走原本整寬貼圖、非九宮格', () => {
        const { uploads } = prepare();
        const { gradient, sprite } = make(300, 120);
        gradient.setLinearGradient(90, STOPS, { cornerRadius: 8 });
        const data = uploads[uploads.length - 1];
        assert.equals(data.length / 4 / 120, 300, '貼圖寬度仍為元件寬度 300');
        assert.equals(sprite.type, Sprite.Type.SIMPLE, '非九宮格');
        assert.equals((sprite.spriteFrame as SpriteFrame).insetLeft ?? 0, 0, '沒有 inset');
    });

    suite.test('放射漸層不受影響：仍為 SIMPLE', () => {
        prepare();
        const { gradient, sprite } = make(300, 120);
        gradient.setRadialGradient(STOPS, { cornerRadius: 8 });
        assert.equals(sprite.type, Sprite.Type.SIMPLE, '放射走舊畫法');
    });

    suite.test('寬度小於左右保留區之和：退回舊畫法', () => {
        prepare();
        const { gradient, sprite } = make(20, 120);
        gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        assert.equals(sprite.type, Sprite.Type.SIMPLE, '寬 20 < 22，走舊畫法');
    });

    suite.test('高度超過 1024：退回舊畫法（避免縮放造成圓角錯位）', () => {
        prepare();
        const { gradient, sprite } = make(300, 1100);
        gradient.setLinearGradient(180, STOPS, { cornerRadius: 8 });
        assert.equals(sprite.type, Sprite.Type.SIMPLE, '高度 1100 走舊畫法');
    });

    return suite;
}
