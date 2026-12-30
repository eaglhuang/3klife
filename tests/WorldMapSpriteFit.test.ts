/**
 * WorldMapSpriteFit.test.ts — 大地圖疊圖大小等於地圖大小（PROG-2-12376）
 * 鎖住：疊圖貼圖 640×480 指定給 spriteFrame 後，節點仍是 1280×960（sizeMode 不再是 TRIMMED）。
 */
import { Sprite, UITransform } from 'cc';
import { assert, TestSuite } from './TestRunner';
import { fitSpriteToSize } from '../assets/scripts/ui/world/WorldMapSpriteFit';

/** 模擬 Cocos：TRIMMED 時指定 spriteFrame 會把節點大小改成貼圖大小 */
function makeSprite(w: number, h: number): { sprite: any; ui: any; assign: (tw: number, th: number) => void } {
    const ui: any = { width: w, height: h, setContentSize(a: number, b: number) { this.width = a; this.height = b; } };
    const sprite: any = { sizeMode: 1, node: { getComponent: (c: unknown) => (c === UITransform ? ui : null) } };
    return {
        sprite, ui,
        assign: (tw, th) => { if (sprite.sizeMode === 1) { ui.width = tw; ui.height = th; } },
    };
}

export function createWorldMapSpriteFitSuite(): TestSuite {
    const suite = new TestSuite('WorldMapSpriteFit (疊圖大小＝地圖大小)');

    suite.test('不處理時：TRIMMED 換圖會縮成 640×480（重現 bug）', () => {
        const s = makeSprite(1280, 960);
        s.assign(640, 480);
        assert.equals('640x480', `${s.ui.width}x${s.ui.height}`, '對照組應縮半');
    });

    suite.test('設 CUSTOM 後換 640×480 貼圖，大小維持 1280×960', () => {
        const s = makeSprite(1280, 960);
        fitSpriteToSize(s.sprite as Sprite, 1280, 960);
        s.assign(640, 480);
        assert.equals(Sprite.SizeMode.CUSTOM, s.sprite.sizeMode, 'sizeMode 應為 CUSTOM');
        assert.equals('1280x960', `${s.ui.width}x${s.ui.height}`, '疊圖大小應等於地圖大小');
    });

    suite.test('換圖後再呼叫一次也會把大小設回來（保險）', () => {
        const s = makeSprite(640, 480);
        fitSpriteToSize(s.sprite as Sprite, 1280, 960);
        assert.equals('1280x960', `${s.ui.width}x${s.ui.height}`, '應設回地圖大小');
    });

    suite.test('null Sprite 不丟錯', () => {
        fitSpriteToSize(null, 1280, 960);
        assert.equals(1, 1);
    });

    return suite;
}
