/**
 * CityPagesFlag.test.ts — 各城總表／城況頁入口開關（cityPagesOn）與 worldTableOn 的獨立性測試
 */
import { assert, TestSuite } from './TestRunner';
import { cityPagesOn, setCityPagesOnForTest } from '../assets/scripts/core/economy/CityPagesFlag';
import { setWorldTableOnForTest, worldTableOn } from '../assets/scripts/core/world/CityStartOwners';
import { openCityLedger } from '../assets/scripts/ui/components/CityLedgerPanel';
import { openCityStatus } from '../assets/scripts/ui/components/CityStatusPanel';

export function createCityPagesFlagSuite(): TestSuite {
    const suite = new TestSuite('CityPagesFlag');

    suite.test('預設關：資料檔 cityPagesOn 為 false，cityPagesOn() 為 false', () => {
        setCityPagesOnForTest(null);
        assert.isFalse(cityPagesOn(), '預設應為關');
    });

    suite.test('獨立性：worldTableOn 為 true 時 cityPagesOn 仍為 false', () => {
        const prevWorld = worldTableOn();
        setCityPagesOnForTest(null);
        setWorldTableOnForTest(true);
        try {
            assert.isTrue(worldTableOn(), 'worldTableOn 應為開');
            assert.isFalse(cityPagesOn(), 'cityPagesOn 應仍為關');
        } finally {
            setWorldTableOnForTest(prevWorld);
        }
    });

    suite.test('開關關閉：openCityLedger、openCityStatus 回 null（不碰 parent）', () => {
        setCityPagesOnForTest(false);
        try {
            assert.equals(null, openCityLedger(null as never));
            assert.equals(null, openCityStatus(null as never));
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    suite.test('開關開啟：cityPagesOn() 為 true（入口是否真開出，留給 Cocos 內實機驗收）', () => {
        setCityPagesOnForTest(true);
        try {
            assert.isTrue(cityPagesOn(), '開關應為開');
        } finally {
            setCityPagesOnForTest(null);
        }
    });

    return suite;
}
