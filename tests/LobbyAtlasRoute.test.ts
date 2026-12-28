/**
 * LobbyAtlasRoute.test.ts — 大廳取圖（大廳圖集已取消，併入共用圖集，PROG-2-12785）。純函式，無 cc。
 * 大廳圖集目錄與 LobbyAtlasIndex.ts 已刪除；大廳獨用的 btn_primary_* 改命中 shared。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { streetAtlasRouteOf, type StreetAtlasManifest } from '../assets/scripts/ui/life/StreetAtlasIndex';
import { SHARED_ATLAS_DIR, SHARED_ATLAS_TAG } from '../assets/scripts/ui/life/SharedAtlasIndex';

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_FILE = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'shared', 'shared_atlas.json');
const LOBBY_DIR = path.join(ROOT, 'assets', 'resources', 'ui-atlas', 'lobby');
const LOBBY_INDEX_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'LobbyAtlasIndex.ts');
const UI_ATLAS_FILE = path.join(ROOT, 'assets', 'scripts', 'ui', 'life', 'UiAtlasImage.ts');

function loadManifest(): StreetAtlasManifest {
    return JSON.parse(fs.readFileSync(MANIFEST_FILE, 'utf8')) as StreetAtlasManifest;
}

export function createLobbyAtlasRouteSuite(): TestSuite {
    const suite = new TestSuite('LobbyAtlasRoute');

    suite.test('大廳圖集已取消：ui-atlas/lobby 目錄與 LobbyAtlasIndex.ts 不存在', () => {
        assert.isTrue(!fs.existsSync(LOBBY_DIR), '大廳圖集目錄應已刪除');
        assert.isTrue(!fs.existsSync(LOBBY_INDEX_FILE), 'LobbyAtlasIndex.ts 應已刪除');
    });

    suite.test('常數：共用圖集 tag 與目錄', () => {
        assert.equals(SHARED_ATLAS_TAG, 'ui-atlas:shared');
        assert.equals(SHARED_ATLAS_DIR, 'ui-atlas/shared');
    });

    suite.test('路由：大廳按鈕 btn_primary_normal 命中共用圖集，子矩形與 manifest 一致', () => {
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

    suite.test('路由：大廳三態按鈕（normal／pressed／disabled）都在共用圖集', () => {
        const m = loadManifest();
        for (const st of ['normal', 'pressed', 'disabled']) {
            const r = streetAtlasRouteOf(m, `sprites/ui_families/common/commerce/btn_primary_${st}/spriteFrame`);
            assert.equals(r.kind, 'atlas', `btn_primary_${st} 應命中共用圖集`);
        }
    });

    suite.test('路由：卡紙底（parchment/frame）在共用圖集', () => {
        const r = streetAtlasRouteOf(loadManifest(), 'sprites/ui_families/common/parchment/frame/spriteFrame');
        assert.equals(r.kind, 'atlas');
    });

    suite.test('路由：武將頭像與立繪不進共用圖集，退回散圖並保留原路徑', () => {
        const m = loadManifest();
        const head = streetAtlasRouteOf(m, 'sprites/ui_avatars/unknown_avatar_f/spriteFrame');
        assert.equals(head.kind, 'fallback');
        assert.equals(head.kind === 'fallback' ? head.resPath : '', 'sprites/ui_avatars/unknown_avatar_f/spriteFrame');
        const portrait = streetAtlasRouteOf(m, 'sprites/generals/standee/x_standee/spriteFrame');
        assert.equals(portrait.kind, 'fallback');
    });

    suite.test('清單：共用圖集每張 1024，座標不越界', () => {
        const m = loadManifest();
        for (const s of m.sheets) assert.equals(s.size, 1024);
        for (const f of Object.values(m.frames)) {
            assert.isTrue(f.x >= 0 && f.y >= 0 && f.x + f.w <= 1024 && f.y + f.h <= 1024, `座標越界：${f.sheet}`);
        }
    });

    suite.test('開關：UiAtlasImage 已無大廳開關與大廳圖集引用，且無 console.log', () => {
        const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(!/UI_ATLAS_LOBBY_ENABLED|LOBBY_ATLAS/.test(src), '大廳圖集相關常數應已移除');
        assert.isTrue(/export const UI_ATLAS_STREET_ENABLED = false;/.test(src), '大街總開關預設應為 false');
        assert.isTrue(!/console\.log/.test(src), 'UI 取圖檔不得用 console.log');
    });

    suite.test('釋放：不帶 autoReleaseTexture（預設不銷毀）', () => {
        const src = fs.readFileSync(UI_ATLAS_FILE, 'utf8');
        assert.isTrue(!/autoReleaseTexture/.test(src), '預設不銷毀');
    });

    return suite;
}
