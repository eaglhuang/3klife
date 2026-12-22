/**
 * LifeSceneArt.test.ts — 生活場景背景圖路徑與缺圖退回檢查（PROG-2-10501～10506 接線）
 *
 * - 路徑規則純邏輯檢查（不載入 Cocos）
 * - 六張場景圖與 scenes.meta 存在，且各圖 .meta 帶 uuid
 * - LifeProtoScene 有依 sceneId 載入底圖、缺圖退回的接線
 */
import { assert, TestSuite } from './TestRunner';
import { sceneArtPath } from '../assets/scripts/core/life/LifeSceneArt';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const SCENE_DIR = 'assets/resources/life/scenes';
const SCENE_SRC = 'assets/scripts/ui/life/cocos/LifeProtoScene.ts';
const SCENE_IDS = ['mkt_street', 'mkt_tavern', 'mkt_smithy', 'edu_academy', 'out_ferry', 'mkt_teahouse'];

export function createLifeSceneArtSuite(): TestSuite {
    const suite = new TestSuite('LifeSceneArt (生活場景背景圖 PROG-2-10501～10506)');

    suite.test('合法 sceneId 對應 life/scenes/<id>/spriteFrame', () => {
        assert.equals(sceneArtPath('mkt_street'), 'life/scenes/mkt_street/spriteFrame');
    });

    suite.test('不合法 sceneId（路徑穿越、大寫、空字串）回傳 null', () => {
        assert.equals(sceneArtPath('../x'), null);
        assert.equals(sceneArtPath('Mkt_Street'), null);
        assert.equals(sceneArtPath(''), null);
        assert.equals(sceneArtPath('a/b'), null);
    });

    suite.test('六張場景圖與 scenes.meta 齊全', () => {
        assert.isTrue(fs.existsSync(`${SCENE_DIR}.meta`), '缺 scenes.meta');
        for (const id of SCENE_IDS) {
            assert.isTrue(fs.existsSync(`${SCENE_DIR}/${id}.png`), `缺 ${id}.png`);
            const meta = fs.readFileSync(`${SCENE_DIR}/${id}.png.meta`, 'utf8');
            assert.isTrue(/"uuid"\s*:\s*"[0-9a-f-]{36}"/.test(meta), `${id}.png.meta 無 uuid`);
        }
    });

    suite.test('LifeProtoScene 依 sceneId 載入底圖，缺圖退回既有背景且不報錯', () => {
        const src = fs.readFileSync(SCENE_SRC, 'utf8');
        assert.isTrue(src.includes('sceneArtPath('), 'LifeProtoScene 未使用 sceneArtPath');
        assert.isTrue(src.includes('resources.load('), 'LifeProtoScene 未載入底圖');
        assert.isTrue(src.includes('releaseSceneArt(') && src.includes('decRef()'), '場景切換未釋放底圖');
        assert.isTrue(src.includes('setArtVisible('), '底圖顯示時未隱藏佔位色塊');
    });

    return suite;
}
