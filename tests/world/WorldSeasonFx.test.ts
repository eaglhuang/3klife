/**
 * 大地圖四季特效：季節→特效對應、天氣 null 不演、開關與季節未知時清空。
 */
import { assert, TestSuite } from '../TestRunner';
import {
    pushClockSeason,
    seasonFromClock,
    WORLD_SEASON_FX_ON,
    worldSeasonEffects,
    worldSeasonFxEffects,
    worldWeatherAt,
} from '../../assets/scripts/core/world/WorldSeasonFx';

export function createWorldSeasonFxSuite(): TestSuite {
    const suite = new TestSuite('WorldSeasonFx (大地圖四季特效)');
    const base = { enabled: true, seasonIndex: 1, weather: null, dateKey: '2026-12-27' } as const;

    suite.test('開關預設開', () => {
        assert.isTrue(WORLD_SEASON_FX_ON);
    });

    suite.test('季節對應：春花瓣、夏無、秋落葉、冬雪', () => {
        assert.equals('sakura', worldSeasonEffects(1).join(','));
        assert.lengthEquals(0, worldSeasonEffects(2));
        assert.equals('maple', worldSeasonEffects(3).join(','));
        assert.equals('snow', worldSeasonEffects(4).join(','));
    });

    suite.test('天氣讀取接口目前回 null', () => {
        assert.equals(null, worldWeatherAt('city', 1, 1, 1));
    });

    suite.test('天氣 null 時只演季節，不加天氣層', () => {
        assert.equals('maple', worldSeasonFxEffects({ ...base, seasonIndex: 3 }).join(','));
        assert.equals('sakura', worldSeasonFxEffects(base).join(','));
    });

    suite.test('有天氣資料時以天氣為準（雨、雪）', () => {
        assert.isTrue(worldSeasonFxEffects({ ...base, seasonIndex: 2, weather: 'rain' }).indexOf('rain') >= 0);
        assert.equals('snow', worldSeasonFxEffects({ ...base, seasonIndex: 1, weather: 'snow' }).join(','));
    });

    suite.test('關閉或季節未知時清空（收起特效）', () => {
        assert.lengthEquals(0, worldSeasonFxEffects({ ...base, enabled: false }));
        assert.lengthEquals(0, worldSeasonFxEffects({ ...base, seasonIndex: null }));
        assert.lengthEquals(0, worldSeasonFxEffects({ ...base, enabled: false, weather: 'rain' }));
    });

    suite.test('季節只取 GameClock：1～4 有效，其他或讀不到回 null', () => {
        assert.equals(3, seasonFromClock(() => ({ currentSeason: 3 })));
        assert.equals(null, seasonFromClock(() => ({ currentSeason: 5 })));
        assert.equals(null, seasonFromClock(() => ({ currentSeason: 2.5 })));
        assert.equals(null, seasonFromClock(() => null));
        assert.equals(null, seasonFromClock(() => { throw new Error('no session'); }));
    });

    suite.test('宿主呼叫得到：pushClockSeason 把 GameClock 的季送進 sink，讀不到送 null', () => {
        const calls: (number | null)[] = [];
        const sink = { setSeasonFx: (s: number | null) => { calls.push(s); } };
        assert.equals(4, pushClockSeason(sink, () => ({ currentSeason: 4 })) as number);
        assert.equals(null, pushClockSeason(sink, () => { throw new Error('x'); }));
        assert.equals('4,null', calls.map(String).join(','));
    });

    return suite;
}
