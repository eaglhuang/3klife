/**
 * 逐城易主紀錄測試：只留最近 3 筆、新的在前、季別文字、無紀錄不出行、不改輸入。
 */
import { assert, TestSuite } from '../TestRunner';
import {
    CityOwnerHistory, historyLine, historyLines, recordOwnerChange, recentOwnerChanges, seasonWhen,
} from '../../assets/scripts/core/world/CityOwnerHistory';

const t = (_k: string, zh: string): string => zh;
const names: Record<string, string> = { yuan: '袁紹軍', wei: '曹操軍', shu: '劉備軍', wu: '孫權軍' };
const nameOf = (id: string): string | undefined => names[id];

export function createCityOwnerHistorySuite(): TestSuite {
    const suite = new TestSuite('CityOwnerHistory');

    suite.test('只留最近 3 筆，新的在前，不改輸入', () => {
        const h0: CityOwnerHistory = {};
        let h = recordOwnerChange(h0, 'ye', { season: 1, fromNation: 'yuan', toNation: 'wei' });
        h = recordOwnerChange(h, 'ye', { season: 2, fromNation: 'wei', toNation: 'shu' });
        h = recordOwnerChange(h, 'ye', { season: 3, fromNation: 'shu', toNation: 'wu' });
        h = recordOwnerChange(h, 'ye', { season: 4, fromNation: 'wu', toNation: 'yuan' });
        const r = recentOwnerChanges(h, 'ye');
        assert.equals(3, r.length);
        assert.equals(4, r[0].season);
        assert.equals(2, r[2].season);
        assert.equals(0, Object.keys(h0).length);
        assert.equals(0, recentOwnerChanges(h, 'other').length);
    });

    suite.test('原持有者＝新持有者不記錄；空城 id 不記錄', () => {
        const h = recordOwnerChange({}, 'ye', { season: 1, fromNation: 'wei', toNation: 'wei' });
        assert.equals(0, Object.keys(h).length);
        assert.equals(0, Object.keys(recordOwnerChange({}, '', { season: 1, fromNation: null, toNation: 'wei' })).length);
    });

    suite.test('季別文字：今年、去年、前年、N 年前；季序不明或未來回 null', () => {
        // 目前＝第 3 年（索引 8～11）冬＝11
        assert.equals('今年秋', seasonWhen(10, 11, t));
        assert.equals('去年秋', seasonWhen(6, 11, t));
        assert.equals('前年春', seasonWhen(0, 11, t));
        assert.equals('4年前冬', seasonWhen(3, 16, t));
        assert.equals(null, seasonWhen(null, 11, t));
        assert.equals(null, seasonWhen(5, null, t));
        assert.equals(null, seasonWhen(12, 11, t));
    });

    suite.test('單行文字：有季別；無季別只有原→新；原持有者空為無主；名稱不明為有主', () => {
        assert.equals('去年秋：袁紹軍→曹操軍', historyLine({ season: 6, fromNation: 'yuan', toNation: 'wei' }, 11, nameOf, t));
        assert.equals('袁紹軍→曹操軍', historyLine({ season: null, fromNation: 'yuan', toNation: 'wei' }, 11, nameOf, t));
        assert.equals('無主→曹操軍', historyLine({ season: null, fromNation: null, toNation: 'wei' }, null, nameOf, t));
        assert.equals('袁紹軍→有主', historyLine({ season: null, fromNation: 'yuan', toNation: 'zzz' }, null, nameOf, t));
    });

    suite.test('無紀錄回空陣列（畫面不顯示該段）；有紀錄依新到舊', () => {
        assert.equals(0, historyLines({}, 'ye', 11, nameOf, t).length);
        let h = recordOwnerChange({}, 'ye', { season: 6, fromNation: 'yuan', toNation: 'wei' });
        h = recordOwnerChange(h, 'ye', { season: 10, fromNation: 'wei', toNation: 'shu' });
        const lines = historyLines(h, 'ye', 11, nameOf, t);
        assert.equals(2, lines.length);
        assert.equals('今年秋：曹操軍→劉備軍', lines[0]);
        assert.equals('去年秋：袁紹軍→曹操軍', lines[1]);
    });

    return suite;
}
