/**
 * StreetAtlasRoute.test.ts — 大街取圖路由（純函式，無 cc）：路徑正規化、圖集命中／退回、記錄、開關預設。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import {
    recordStreetFallback,
    streetAtlasRouteOf,
    streetResPathToOriginal,
    type StreetAtlasManifest,
} from '../assets/scripts/ui/life/StreetAtlasIndex';

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_FILE = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'street', 'street_atlas.json');
const UI_ATLAS_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'UiAtlasImage.ts');

function loadManifest(): StreetAtlasManifest {
    return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')) as StreetAtlasManifest;
}

export function createStreetAtlasRouteSuite(): TestSuite {
    const suite = new TestSuite('StreetAtlasRoute');

    suite.test('路徑正規化：去 /spriteFrame、/texture 後綴與副檔名，補 assets/resources 前綴與 .png', () => {
        assert.equals(streetResPathToOriginal('life/skill-art/archery/spriteFrame'), 'assets/resources/life/skill-art/archery.png');
        assert.equals(streetResPathToOriginal('life/skill-art/archery'), 'assets/resources/life/skill-art/archery.png');
        assert.equals(streetResPathToOriginal('life\\skill-art\\archery.png'), 'assets/resources/life/skill-art/archery.png');
    });

    suite.test('路由：圖集內的技能圖命中 atlas，子矩形與 manifest 一致', () => {
        const m = loadManifest();
        const r = streetAtlasRouteOf(m, 'life/skill-art/archery/spriteFrame');
        assert.equals(r.kind, 'atlas');
        if (r.kind !== 'atlas') return;
        const want = m.frames['assets/resources/life/skill-art/archery.png'];
        assert.equals(r.sheet, want.sheet);
        assert.equals(r.frame.x, want.x);
        assert.equals(r.frame.w, want.w);
    });

    suite.test('路由：不在圖集的圖（jpg 場景底圖、武將頭像）退回 fallback，保留原路徑', () => {
        const m = loadManifest();
        const jpg = streetAtlasRouteOf(m, 'life/scenes/city_map_paper.jpg');
        assert.equals(jpg.kind, 'fallback');
        assert.equals(jpg.kind === 'fallback' ? jpg.resPath : '', 'life/scenes/city_map_paper.jpg');
        const head = streetAtlasRouteOf(m, 'sprites/generals/qhead/x_qhead/texture');
        assert.equals(head.kind, 'fallback');
    });

    suite.test('記錄：enabled=false 不記；enabled=true 去重記下退回圖名', () => {
        const list: string[] = [];
        recordStreetFallback(list, 'a/x', false);
        assert.equals(list.length, 0);
        recordStreetFallback(list, 'a/x', true);
        recordStreetFallback(list, 'a/x', true);
        recordStreetFallback(list, 'a/y', true);
        assert.equals(list.length, 2);
        assert.equals(list[0], 'a/x');
    });

    suite.test('開關預設：UI_ATLAS_STREET_ENABLED 與 RECORD_FALLBACK 皆為 false（原始碼層級檢查）', () => {
        const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(/export const UI_ATLAS_STREET_ENABLED = false;/.test(src), '總開關預設應為 false');
        assert.isTrue(/export const RECORD_FALLBACK = false;/.test(src), '記錄旗標預設應為 false');
        assert.isTrue(!/console\.log/.test(src), 'UI 取圖檔不得用 console.log');
    });

    return suite;
}
