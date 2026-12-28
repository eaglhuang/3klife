/**
 * LobbyAtlasRoute.test.ts — 大廳取圖路由（純函式，無 cc）：命中圖集、頭像退回、開關預設、清單與 tag。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { streetAtlasRouteOf, type StreetAtlasManifest } from '../assets/scripts/ui/life/StreetAtlasIndex';
import { LOBBY_ATLAS_DIR, LOBBY_ATLAS_TAG } from '../assets/scripts/ui/life/LobbyAtlasIndex';

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_FILE = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'lobby', 'lobby_atlas.json');
const UI_ATLAS_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'UiAtlasImage.ts');

function loadManifest(): StreetAtlasManifest {
    return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')) as StreetAtlasManifest;
}

export function createLobbyAtlasRouteSuite(): TestSuite {
    const suite = new TestSuite('LobbyAtlasRoute');

    suite.test('常數：tag 與圖集目錄為大廳專用，不與大街、武將詳情共用', () => {
        assert.equals(LOBBY_ATLAS_TAG, 'ui-atlas:lobby');
        assert.equals(LOBBY_ATLAS_DIR, 'ui-atlas/lobby');
    });

    suite.test('路由：大廳專屬的商店按鈕命中圖集，子矩形與 manifest 一致', () => {
        const m = loadManifest();
        const res = 'sprites/ui_families/common/commerce/btn_primary_normal/spriteFrame';
        const r = streetAtlasRouteOf(m, res);
        assert.equals(r.kind, 'atlas');
        if (r.kind !== 'atlas') return;
        const want = m.frames['assets/resources/sprites/ui_families/common/commerce/btn_primary_normal.png'];
        assert.equals(r.sheet, want.sheet);
        assert.equals(r.frame.x, want.x);
        assert.equals(r.frame.y, want.y);
        assert.equals(r.frame.w, want.w);
        assert.equals(r.frame.h, want.h);
    });

    suite.test('路由：與武將詳情共用的卡紙底（parchment/frame）已移入共用圖集，大廳頁圖集不重複', () => {
        const m = loadManifest();
        assert.equals(streetAtlasRouteOf(m, 'sprites/ui_families/common/parchment/frame/spriteFrame').kind, 'fallback');
        const shared = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'shared', 'shared_atlas.json'), 'utf8')) as StreetAtlasManifest;
        const r = streetAtlasRouteOf(shared, 'sprites/ui_families/common/parchment/frame/spriteFrame');
        assert.equals(r.kind, 'atlas');
    });

    suite.test('路由：武將頭像與立繪不進大廳圖集，退回散圖並保留原路徑', () => {
        const m = loadManifest();
        const head = streetAtlasRouteOf(m, 'sprites/ui_avatars/unknown_avatar_f/spriteFrame');
        assert.equals(head.kind, 'fallback');
        assert.equals(head.kind === 'fallback' ? head.resPath : '', 'sprites/ui_avatars/unknown_avatar_f/spriteFrame');
        const portrait = streetAtlasRouteOf(m, 'sprites/generals/standee/x_standee/spriteFrame');
        assert.equals(portrait.kind, 'fallback');
    });

    suite.test('清單：大廳圖集 1 張、尺寸 2048，座標不越界', () => {
        const m = loadManifest();
        assert.equals(m.sheets.length, 1);
        for (const s of m.sheets) assert.equals(s.size, 2048);
        for (const f of Object.values(m.frames)) {
            assert.isTrue(f.x >= 0 && f.y >= 0 && f.x + f.w <= 2048 && f.y + f.h <= 2048, `座標越界：${f.sheet}`);
        }
    });

    suite.test('開關預設：UI_ATLAS_LOBBY_ENABLED 為 false，且無 console.log', () => {
        const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(/export const UI_ATLAS_LOBBY_ENABLED = false;/.test(src), '大廳總開關預設應為 false');
        assert.isTrue(!/console\.log/.test(src), 'UI 取圖檔不得用 console.log');
    });

    suite.test('釋放：大廳常駐，不在離開時釋放；UiAtlasImage 不帶 autoReleaseTexture', () => {
        const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(!/autoReleaseTexture/.test(src), '預設不銷毀');
        assert.isTrue(/LOBBY_ATLAS_TAG/.test(src), 'UiAtlasImage 應掛大廳 tag');
    });

    return suite;
}
