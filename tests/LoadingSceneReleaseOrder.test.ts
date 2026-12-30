// @spec-source → 載入畫面釋放背景的順序守門；PROG-2-12370
/**
 * LoadingSceneReleaseOrder.test.ts
 * 鎖住：LoadingScene._startTransition 中，釋放背景（decRef）到 director.loadScene 之間不可有 await，
 * 且 decRef 前要先把 Sprite 的 spriteFrame 設 null；await localeReady 必須在 decRef 之前。
 * 背景：#4590 把 await 插在 decRef 與 loadScene 之間，背景節點多渲染數幀，噴 getGFXTexture／updateUVs 讀 null。
 */
import { TestSuite, assert } from './TestRunner';

const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

export function createLoadingSceneReleaseOrderSuite(): TestSuite {
    const suite = new TestSuite('LoadingSceneReleaseOrder (載入畫面釋放背景順序 PROG-2-12370)');
    const src: string = fs.readFileSync(path.join(ROOT, 'assets/scripts/ui/scenes/LoadingScene.ts'), 'utf8').replace(/\r\n/g, '\n');
    const start = src.indexOf('private async _startTransition()');
    const body = start >= 0 ? src.slice(start) : '';

    suite.test('找得到 _startTransition 與 decRef／loadScene', () => {
        assert.isTrue(start >= 0, '找不到 _startTransition');
        assert.isTrue(body.indexOf('this._bgSpriteFrame.decRef()') > 0, '找不到背景 decRef');
        assert.isTrue(body.indexOf('director.loadScene(target.name') > 0, '找不到 loadScene');
    });

    suite.test('await localeReady 在 decRef 之前', () => {
        const wait = body.indexOf('await localeReady');
        const dec = body.indexOf('this._bgSpriteFrame.decRef()');
        assert.isTrue(wait > 0 && wait < dec, 'await localeReady 必須在背景 decRef 之前');
    });

    suite.test('decRef 到 loadScene 之間沒有 await', () => {
        const dec = body.indexOf('this._bgSpriteFrame.decRef()');
        const load = body.indexOf('director.loadScene(target.name');
        assert.isTrue(dec > 0 && load > dec, '順序應為 decRef 再 loadScene');
        const between = body.slice(dec, load).replace(/\/\/.*$/gm, '');
        assert.isTrue(!/\bawait\b/.test(between), 'decRef 與 loadScene 之間不可有 await（背景會在貼圖釋放後多渲染數幀）');
    });

    suite.test('decRef 前先把 Sprite 的 spriteFrame 設 null', () => {
        const nul = body.indexOf('bgSprite.spriteFrame = null');
        const dec = body.indexOf('this._bgSpriteFrame.decRef()');
        assert.isTrue(nul > 0 && nul < dec, '要先 bgSprite.spriteFrame = null 再 decRef');
    });

    suite.test('loadScene 失敗時背景重新載回，不留空白', () => {
        const load = body.indexOf('director.loadScene(target.name');
        const tail = body.slice(load, load + 500);
        assert.isTrue(tail.includes('this._loadBackground()'), 'loadScene 失敗分支要重新載背景');
    });

    return suite;
}
