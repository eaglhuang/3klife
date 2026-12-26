/**
 * GeneralDetailSkillIcon.test.ts — 技能小圖釋放時只放自己持有的貼圖
 *
 * 事故：動態合圖把 spriteFrame.texture 換成共用合圖貼圖，clear() 反查後 decRef，
 * 整張合圖被銷毀，按「回名冊」後畫面畫到已銷毀的貼圖而黑屏。
 *
 * Unity 對照：Addressables 要 Release 當初拿到的 handle，不可從 Image.sprite.texture 反查（SpriteAtlas 會換貼圖）。
 */
import * as cc from 'cc';
import { assert, TestSuite } from './TestRunner';

interface SkillIconLike { show(skillId: string): void; clear(): void; }
// 用 require：靜態 import 會把整個畫面檔拉進測試型別檢查（cc.mock 沒有那些成員）
const { SkillIcon } = require('../assets/scripts/ui/general-detail/GeneralDetailScreen') as {
    SkillIcon: new (sprite: cc.Sprite) => SkillIconLike;
};

class CountedTexture {
    public refCount = 0;
    public addRef(): void { this.refCount += 1; }
    public decRef(): void { this.refCount -= 1; }
}

export function createGeneralDetailSkillIconSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailSkillIcon');

    suite.test('貼圖被合圖換掉後，clear 只釋放載入的原貼圖', () => {
        const own = new CountedTexture();
        const atlas = new CountedTexture();
        const resources = cc.resources as unknown as Record<string, unknown>;
        const previous = resources['load'];
        const frameProto = cc.SpriteFrame.prototype as unknown as Record<string, unknown>;
        const previousDestroy = frameProto['destroy'];
        let destroyed = 0;
        resources['load'] = (_path: string, _type: unknown, done: (error: null, asset: unknown) => void) => done(null, own);
        frameProto['destroy'] = () => { destroyed += 1; };
        try {
            const sprite = { isValid: true, spriteFrame: null as null | { texture: unknown } };
            const icon = new SkillIcon(sprite as unknown as cc.Sprite);
            const skillId = 'smithing';
            icon.show(skillId);
            assert.equals(own.refCount, 1);
            // 引擎畫過一次後，把 frame 的貼圖換成動態合圖
            sprite.spriteFrame!.texture = atlas;
            icon.clear();
            assert.equals(atlas.refCount, 0, '共用合圖貼圖不可被 decRef');
            assert.equals(own.refCount, 0, '載入時 addRef 的原貼圖要放掉');
            assert.equals(destroyed, 1, '自建的 SpriteFrame 要銷毀');
            icon.clear();
            assert.equals(own.refCount, 0, '重複 clear 不可多放一次');
        } finally {
            resources['load'] = previous;
            frameProto['destroy'] = previousDestroy;
        }
    });

    return suite;
}
