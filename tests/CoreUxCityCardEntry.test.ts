import { assert, TestSuite } from './TestRunner';
import { CITY_CARD_NEW_DEFAULT, cityCardEntryOn } from '../assets/scripts/ui/coreux/CityCardEntry';

export function createCoreUxCityCardEntrySuite(): TestSuite {
    const suite = new TestSuite('CoreUxCityCardEntry（點城說明卡入口，開關預設關）');

    suite.test('開關預設關：沒設定時不開新卡，走舊卡', () => {
        assert.equals(false, CITY_CARD_NEW_DEFAULT);
        assert.equals(false, cityCardEntryOn());
    });

    suite.test('明確開啟才回 true；明確關閉即使預設改開也關', () => {
        assert.equals(true, cityCardEntryOn(true));
        assert.equals(false, cityCardEntryOn(false));
    });

    return suite;
}
