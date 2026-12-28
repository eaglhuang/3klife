/**
 * GeneralDetailAtlasRoute.test.ts — 武將詳情取圖路由（純函式，無 cc）：命中圖集、頭像／立繪退回、開關預設、離開釋放。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { streetAtlasRouteOf, type StreetAtlasManifest } from '../assets/scripts/ui/life/StreetAtlasIndex';
import { GENERAL_DETAIL_ATLAS_DIR, GENERAL_DETAIL_ATLAS_TAG } from '../assets/scripts/ui/life/GeneralDetailAtlasIndex';

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_FILE = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'general-detail', 'general_detail_atlas.json');
const UI_ATLAS_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'UiAtlasImage.ts');
const SCREEN_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'general-detail', 'GeneralDetailScreen.ts');
const PRESENTER_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'components', 'character-ds3', 'GeneralDetailChromePresenter.ts');

function loadManifest(): StreetAtlasManifest {
    return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')) as StreetAtlasManifest;
}

export function createGeneralDetailAtlasRouteSuite(): TestSuite {
    const suite = new TestSuite('GeneralDetailAtlasRoute');

    suite.test('常數：tag 與圖集目錄為武將詳情專用，不與大街共用', () => {
        assert.equals(GENERAL_DETAIL_ATLAS_TAG, 'ui-atlas:general-detail');
        assert.equals(GENERAL_DETAIL_ATLAS_DIR, 'ui-atlas/general-detail');
    });

    suite.test('路由：武將詳情的階級徽章命中圖集，子矩形與 manifest 一致', () => {
        const m = loadManifest();
        const res = 'sprites/ui_families/general_detail/icons/v3_parts/badge_rarity_common_flat/spriteFrame';
        const r = streetAtlasRouteOf(m, res);
        assert.equals(r.kind, 'atlas');
        if (r.kind !== 'atlas') return;
        const want = m.frames['assets/resources/sprites/ui_families/general_detail/icons/v3_parts/badge_rarity_common_flat.png'];
        assert.equals(r.sheet, want.sheet);
        assert.equals(r.frame.x, want.x);
        assert.equals(r.frame.y, want.y);
        assert.equals(r.frame.w, want.w);
    });

    suite.test('路由：武將頭像（qhead）與立繪不進圖集，退回散圖並保留原路徑', () => {
        const m = loadManifest();
        const head = streetAtlasRouteOf(m, 'sprites/generals/qhead/x_qhead/texture');
        assert.equals(head.kind, 'fallback');
        assert.equals(head.kind === 'fallback' ? head.resPath : '', 'sprites/generals/qhead/x_qhead/texture');
        const portrait = streetAtlasRouteOf(m, 'sprites/generals/standee/x_standee/spriteFrame');
        assert.equals(portrait.kind, 'fallback');
    });

    suite.test('清單：圖集張數 2、尺寸 2048，座標不越界', () => {
        const m = loadManifest();
        assert.equals(m.sheets.length, 2);
        for (const s of m.sheets) assert.equals(s.size, 2048);
        for (const f of Object.values(m.frames)) {
            assert.isTrue(f.x >= 0 && f.y >= 0 && f.x + f.w <= 2048 && f.y + f.h <= 2048, `座標越界：${f.sheet}`);
        }
    });

    suite.test('開關預設：UI_ATLAS_GENERAL_DETAIL_ENABLED 為 false，且無 console.log', () => {
        const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(/export const UI_ATLAS_GENERAL_DETAIL_ENABLED = false;/.test(src), '武將詳情總開關預設應為 false');
        assert.isTrue(!/console\.log/.test(src), 'UI 取圖檔不得用 console.log');
    });

    suite.test('呼叫點與釋放：背景、階級徽章改走統一取圖；離開畫面 releaseByTag，不帶 autoReleaseTexture', () => {
        const presenter = fs.readFileSync(PRESENTER_FILE, 'utf8');
        assert.isTrue(/loadGeneralDetailSpriteFrame\(normalizedPath/.test(presenter), '背景應走統一取圖');
        assert.isTrue(/loadGeneralDetailSpriteFrame\(resourcePath/.test(presenter), '階級徽章應走統一取圖');
        assert.isTrue(/loadFirstAvailableArtCandidate/.test(presenter), '頭像／立繪路徑維持原樣');
        const screen = fs.readFileSync(SCREEN_FILE, 'utf8');
        assert.isTrue(/releaseGeneralDetailAtlas\(services\(\)\.resource\)/.test(screen), '離開武將詳情應釋放圖集');
        const ui = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(!/autoReleaseTexture/.test(ui), '預設不銷毀');
    });

    return suite;
}
