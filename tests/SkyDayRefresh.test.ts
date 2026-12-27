// 天氣換日重畫：排到下一個午夜、回到畫面時對一次，不每幀檢查
import { readFileSync } from 'fs';
import { join } from 'path';
import { TestSuite, assert } from './TestRunner';
import { msToNextSkyDay, watchSkyDay } from '../assets/scripts/ui/life/SkyDayWatch';
import { skyShownKey, skyWeather } from '../assets/scripts/ui/life/LifeSkyWeather';

export function createSkyDayRefreshSuite(): TestSuite {
    const suite = new TestSuite('SkyDayRefresh');
    const HOUR = 3600_000;
    const source = (p: string): string => readFileSync(join(__dirname, '../assets/scripts', p), 'utf8');

    suite.test('下一次：裝置午夜與 UTC+8 午夜取先到的，晚一秒', () => {
        const local = new Date(2026, 11, 26, 23, 0, 0).getTime();
        const world = Date.UTC(2026, 11, 26, 15, 0, 0); // UTC+8 的 23:00
        assert.isTrue(msToNextSkyDay(local) <= HOUR + 1000);
        assert.isTrue(msToNextSkyDay(world) <= HOUR + 1000);
        assert.isTrue(msToNextSkyDay(local) > 0);
    });

    suite.test('計時到了對一次並排下一次；回到畫面也對；解除後都停', () => {
        const timers: Array<(() => void) | null> = [];
        let checks = 0;
        let back: (() => void) | null = null;
        const off = watchSkyDay(() => { checks++; }, {
            returns: [(check) => { back = check; return () => { back = null; }; }],
            now: () => 0,
            setTimer: (fn) => timers.push(fn) - 1,
            clearTimer: (i) => { timers[i as number] = null; },
        });
        assert.equals('0,1', `${checks},${timers.length}`);
        timers[0]!();
        assert.equals('1,2', `${checks},${timers.length}`);
        (back as unknown as () => void)();
        assert.equals('2,2', `${checks},${timers.length}`);
        off();
        assert.equals(null, timers[1]);
        assert.equals(null, back);
    });

    suite.test('記號：同一天同天氣不變，換日就變', () => {
        const key = (d: Date): string => skyShownKey(skyWeather({ seasonIndex: 2, seatId: 'yang', gameYear: 1, slotSeq: 99 }, d, null), d);
        const noon = new Date(2027, 0, 5, 12, 0, 0);
        assert.equals(key(noon), key(new Date(noon.getTime() + 60_000)));
        assert.isTrue(key(noon) !== key(new Date(noon.getTime() + 24 * HOUR)));
    });

    suite.test('大廳接線：換日與回畫面時比對，沒變不重畫', () => {
        const binder = source('ui/core/LobbyHallScreenBinder.ts');
        assert.contains(binder, 'if (skyShownKey(this._skyNow(shown.seasonIndex, now), now) !== shown.key) this._refreshWeather(shown.seasonIndex, shown.daypart);');
        const lobby = source('ui/scenes/LobbyScene.ts');
        assert.contains(lobby, 'watchSkyDay(() => this._lobbyHall?.refreshSkyIfChanged(), {');
        assert.contains(lobby, 'game.on(Game.EVENT_SHOW, check)');
        assert.contains(lobby, 'this.node.on(Node.EventType.CHILD_REMOVED, check)');
        // 大街的重建鍵本來就含兩種日期
        assert.contains(source('ui/life/cocos/LifeProtoScene.ts'), '${hallWeatherDateKey(now)}|${worldWeatherDay(now.getTime())}');
    });

    return suite;
}
