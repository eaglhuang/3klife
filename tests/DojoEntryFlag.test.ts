/**
 * 大廳武將子選單「道場總覽」入口：旗標預設關，列表順序鎖定。
 */
import { assert, TestSuite } from './TestRunner';
import { DOJO_ENTRY_ENABLED } from '../assets/scripts/core/api/dojo/DojoBrowseModel';
import { LOBBY_CATEGORIES, generalsItems } from '../assets/scripts/ui/core/LobbyCityHubController';

const WITHOUT = ['generalList', 'mercenary', 'bonding', 'jobChange', 'spiritCodex', 'honorWall'];

export function createDojoEntryFlagSuite(): TestSuite {
    const suite = new TestSuite('DojoEntryFlag (大廳道場總覽入口)');

    suite.test('DOJO_ENTRY_ENABLED 預設關', () => {
        assert.isFalse(DOJO_ENTRY_ENABLED);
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

    return suite;
}

/** 版面槽數鎖：BtnSub0..N 的數量須 ≥ 武將類開旗標後的項數（含道場總覽） */
import * as fs from 'fs';
import * as path from 'path';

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
