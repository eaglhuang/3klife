/**
 * 城旁標記彙整：沒有來犯的季度也畫；兩個來源先後都併齊；換季清掉；沒接事件條件。
 */
import { assert, TestSuite } from './TestRunner';
import { createSeasonMarkerFeed } from '../assets/scripts/ui/core/SeasonMarkerFeed';
import { GameSession, GAME_SESSION_EVENTS } from '../assets/scripts/core/managers/GameSession';

function rig() {
    let season = 1;
    const bus: string[] = [];
    let shown: readonly string[] = [];
    const feed = createSeasonMarkerFeed<string>({ season: () => season, drain: () => bus.splice(0), refresh: (e) => { shown = e; } });
    return { feed, bus, shown: () => shown.join(), next: () => { season++; } };
}

export function createSeasonMarkerFeedSuite(): TestSuite {
    const suite = new TestSuite('SeasonMarkerFeed（城旁標記）');

    suite.test('來犯先發、季報後發：兩批併在一起；換季從頭', () => {
        const r = rig();
        r.bus.push('attack'); r.feed(['fallback']);
        r.bus.push('world'); r.feed();
        assert.equals('attack,world', r.shown());
        r.next(); r.bus.push('next'); r.feed();
        assert.equals('next', r.shown());
    });

    suite.test('總線沒東西才用帶來的內容；上一季的不留到下一季', () => {
        const r = rig();
        r.feed(['fallback']);
        assert.equals('fallback', r.shown());
        r.next(); r.feed();
        assert.equals('', r.shown());
    });

    suite.test('沒有他國來犯的季度：季報發出時總線拿得到本季大勢', async () => {
        const session = new GameSession();
        session.setAutoSave(false);
        const got: string[] = [];
        let shown = 0;
        const feed = createSeasonMarkerFeed({ season: () => session.gameTime.totalSeasonsElapsed, drain: () => session.drainWorldEvents(), refresh: (e) => { shown = e.length; } });
        session.setEventEmitter({ emit: (name: string) => {
            got.push(name);
            if (name === GAME_SESSION_EVENTS.WorldSeasonReport) feed();
        } });
        await session.advanceSeason();
        assert.isFalse(got.includes(GAME_SESSION_EVENTS.RivalSeasonEvents), '前提：本季沒有來犯');
        assert.isTrue(shown > 0, '標記有資料');
    });

    return suite;
}
