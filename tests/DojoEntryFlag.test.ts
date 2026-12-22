/**
 * 大廳武將子選單「道場總覽」入口：旗標預設關，列表順序鎖定。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { DOJO_ENTRY_ENABLED } from '../assets/scripts/core/api/dojo/DojoBrowseModel';
import { LOBBY_CATEGORIES, generalsItems, computeSubMenuLayout, computeSubMenuWidth, subMenuButtonWidth, SUB_MENU_BTN_MIN_W, SUB_MENU_MAX_W } from '../assets/scripts/ui/core/LobbyCityHubController';

const WITHOUT = ['generalList', 'mercenary', 'bonding', 'jobChange', 'spiritCodex', 'honorWall'];

export function createDojoEntryFlagSuite(): TestSuite {
    const suite = new TestSuite('DojoEntryFlag (大廳道場總覽入口)');

    suite.test('DOJO_ENTRY_ENABLED 已開（PROG 1220 開入口）', () => {
        assert.isTrue(DOJO_ENTRY_ENABLED);
    });

    suite.test('旗標關：武將類維持原 6 項，不含 dojoOverview', () => {
        const ids = generalsItems(false).map((i) => i.id);
        assert.equals(WITHOUT.join(','), ids.join(','));
    });

    suite.test('旗標開：武將類加「道場總覽」，位於榮譽牆之前', () => {
        const items = generalsItems(true);
        const ids = items.map((i) => i.id);
        assert.equals(7, ids.length);
        assert.equals('dojoOverview', ids[ids.length - 2]);
        assert.equals('honorWall', ids[ids.length - 1]);
        assert.equals('道場總覽', items[ids.length - 2].label);
    });

    suite.test('目前 LOBBY_CATEGORIES 的武將類與旗標一致（旗標關時＝6 項）', () => {
        const generals = LOBBY_CATEGORIES.find((c) => c.id === 'generals');
        assert.isTrue(!!generals);
        const ids = (generals?.items ?? []).map((i) => i.id);
        assert.equals(generalsItems(DOJO_ENTRY_ENABLED).map((i) => i.id).join(','), ids.join(','));
    });

    suite.test('LobbyScene：dojoOverview 改導到 _onClickDojoBrowse（命頁道場分頁），不再開舊世家總覽', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/scenes/LobbyScene.ts'), 'utf8');
        assert.isTrue(src.includes('dojoOverview: () => { if (DOJO_ENTRY_ENABLED) this._onClickDojoBrowse(); },'));
        assert.isFalse(src.includes('dojoOverview: () => { if (DOJO_ENTRY_ENABLED) this.onClickSpiritFamilyOverview(); },'));
        assert.isTrue(src.includes("this._resolveGeneralDetailRuntimeTab('Bloodline')"));
    });

    suite.test('道場入口收掉直屏新武將詳情再切命頁；載入中關閉也要作廢', () => {
        const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui', p), 'utf8').replace(/\r\n/g, '\n');
        assert.isTrue(read('scenes/LobbyScene.ts').includes("showLegacyTab(this._resolveGeneralDetailRuntimeTab('Bloodline'))"));
        const show = read('components/GeneralDetailComposite.ts').split('async showLegacyTab(')[1].split('\n    }\n')[0];
        assert.isTrue(show.indexOf('closeGeneralDetailPortraitScreen()') >= 0);
        assert.isTrue(show.indexOf('closeGeneralDetailPortraitScreen()') < show.indexOf('_switchToDs3Tab'));
        const close = read('general-detail/GeneralDetailPortraitWire.ts').split('function closeGeneralDetailPortraitScreen')[1];
        assert.isTrue(close.indexOf('generation++') < close.indexOf('if (!open) return;'));
    });

    return suite;
}

/** 子選單自適應寬：6 格不變、7 格橫直都不超出面板、按鈕不小於下限、文字不截斷 */
export function createSubMenuAdaptiveSuite(): TestSuite {
    const suite = new TestSuite('SubMenu 7 格自適應寬');
    const lefts6 = [16, 188, 360, 532, 704, 876];
    suite.test('6 格（橫直同）寬與位置與舊值完全相同', () => {
        const l = computeSubMenuLayout(6);
        assert.equals(160, subMenuButtonWidth(6));
        assert.equals(1052, computeSubMenuWidth(6));
        assert.equals(lefts6.join(','), l.buttonLefts.join(','));
        assert.isTrue(l.buttonWidth === undefined);
    });
    suite.test('7 格橫屏：面板寬 ≤ 1060，最後一顆不超出面板', () => {
        const l = computeSubMenuLayout(7, SUB_MENU_MAX_W);
        const btn = l.buttonWidth ?? 160;
        assert.isTrue(l.width <= SUB_MENU_MAX_W);
        assert.isTrue(l.buttonLefts[6] + btn + 16 <= l.width);
    });
    suite.test('7 格直屏（可用寬 1060）同樣不超出', () => {
        const l = computeSubMenuLayout(7, 1060);
        const btn = l.buttonWidth ?? 160;
        assert.isTrue(l.width <= 1060);
        assert.isTrue(l.buttonLefts[6] + btn + 16 <= l.width);
    });
    suite.test('7 格：按鈕寬不小於 120、相鄰按鈕不重疊', () => {
        const l = computeSubMenuLayout(7);
        const btn = l.buttonWidth ?? 160;
        assert.isTrue(btn >= SUB_MENU_BTN_MIN_W);
        assert.isTrue(btn >= 120);
        for (let i = 1; i < 7; i++) assert.isTrue(l.buttonLefts[i] - l.buttonLefts[i - 1] >= btn + 12);
    });
    suite.test('武將類開旗標後每項名稱 ≤4 字（文字不截斷）', () => {
        for (const it of generalsItems(true)) {
            assert.isTrue(Array.from(it.label).length <= 4, it.label);
        }
    });
    return suite;
}

/** 版面槽數鎖：BtnSub0..N 的數量須 ≥ 武將類開旗標後的項數（含道場總覽） */

function btnSubSlots(file: string): number {
    const text = fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'ui-spec', 'layouts', file), 'utf8');
    const ids = text.match(/"id":\s*"btnSub\d+"/g) ?? [];
    return ids.length;
}

export function createDojoEntrySlotSuite(): TestSuite {
    const suite = new TestSuite('DojoEntry 版面槽數');
    suite.test('橫屏版面槽數 ≥ 武將類項數（旗標開）', () => {
        assert.isTrue(btnSubSlots('lobby-city-hub-main.json') >= generalsItems(true).length);
    });
    suite.test('直屏版面槽數 ≥ 武將類項數（旗標開）', () => {
        assert.isTrue(btnSubSlots('lobby-city-hub-main.portrait.json') >= generalsItems(true).length);
    });
    return suite;
}
