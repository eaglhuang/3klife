// @spec-source → 大廳左上角：不放主將頭像，改寫都市名；文字往左補位
import * as fs from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { homeCityName } from '../assets/scripts/core/world/CityStartOwners';

const ROOT = join(__dirname, '..');
const read = (p: string): string => fs.readFileSync(join(ROOT, p), 'utf8');
const noKey = (key: string): string => key;

/** 舊頭像尺寸與間距（直屏圓框 108、橫屏 72；文字與頭像間距 20） */
const PORTRAIT_AVATAR = 108;
const LANDSCAPE_AVATAR = 72;
const AVATAR_GAP = 20;

/** 在任意 JSON 樹裡找第一個 name 相符的物件 */
function findByName(node: unknown, name: string): Record<string, unknown> | null {
    if (node === null || typeof node !== 'object') return null;
    if (!Array.isArray(node) && (node as Record<string, unknown>).name === name) return node as Record<string, unknown>;
    for (const v of Object.values(node as Record<string, unknown>)) {
        const hit = findByName(v, name);
        if (hit) return hit;
    }
    return null;
}

export function createLobbyCityNameNoAvatarSuite(): TestSuite {
    const suite = new TestSuite('LobbyCityNameNoAvatar (大廳左上角寫都市名)');

    suite.test('直屏：文字左緣 = 舊 140 − (頭像 108 + 間距 20) = 12，不留空洞', () => {
        const layout = JSON.parse(read('assets/resources/ui-spec/layouts/lobby-hall-screen.layout.portrait.json'));
        const row = findByName(layout, 'LobbyHallScreen_div_4') as { layout: { paddingLeft: number } } | null;
        assert.isTrue(row !== null);
        assert.equals(140 - (PORTRAIT_AVATAR + AVATAR_GAP), row!.layout.paddingLeft);
    });

    suite.test('橫屏：文字左緣 = 舊 92 − (頭像 72 + 間距 20) = 0；右緣仍是 title − 20', () => {
        const src = read('assets/scripts/core/systems/HallLandscapeChrome.ts');
        assert.isTrue(src.includes('const nameW = title - 92 - 20;') === false);
        assert.isTrue(src.includes('const nameW = title - 20;'));
        assert.isTrue(src.includes("box('div_5', nameW, 2 * line, { alignLeft: 0 })"));
        assert.equals(0, 92 - (LANDSCAPE_AVATAR + AVATAR_GAP));
    });

    suite.test('橫屏：舊頭像層（skinLayer_LobbyHallScreen_img_1）不再排版', () => {
        const src = read('assets/scripts/core/systems/HallLandscapeChrome.ts');
        assert.isTrue(src.includes('skinLayer_LobbyHallScreen_img_1') === false);
    });

    suite.test('頭像節點與圓框不再建、不載入、不綁說話', () => {
        const binder = read('assets/scripts/ui/core/LobbyHallScreenBinder.ts');
        const sync = binder.slice(binder.indexOf('private _syncLeadAvatar('), binder.indexOf('private _runningBar'));
        assert.isTrue(sync.includes('ensurePortraitAvatarSprite') === false);
        assert.isTrue(sync.includes('borrowGeneralAvatar') === false);
        assert.isTrue(sync.includes('bindAvatarTalk') === false);
        assert.isTrue(sync.includes('removeLeadAvatarNodes('));
        const hud = read('assets/scripts/ui/core/LobbyPortraitHud.ts');
        assert.isTrue(hud.includes('export function ensurePortraitAvatarSprite') === false);
        assert.isTrue(hud.includes('export function removeLeadAvatarNodes('));
    });

    suite.test('左上角寫都市名：homeCityName(玩家所在州)，益州是成都、不空', () => {
        const binder = read('assets/scripts/ui/core/LobbyHallScreenBinder.ts');
        assert.isTrue(binder.includes("applyField('LobbyHallScreen_div_6', homeCityName(services().session.playerHallMapSeat"));
        assert.equals('成都', homeCityName('yi', noKey));
    });

    return suite;
}
