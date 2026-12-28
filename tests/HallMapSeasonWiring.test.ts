/**
 * HallMapSeasonWiring.test.ts — 季度推進發出他國事件，接到大廳勢力圖聚焦序列（UI-2-0130，UI-2-0123 子項）
 *
 * Unity 對照：PlayMode 前的 EditMode 接線測試，只驗證事件從 GameSession 一路流到鏡頭序列，不碰畫面。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, RivalSeasonEventsPayload } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld, nationDef } from '../assets/scripts/core/systems/RivalNations';
import { HallMapEventCatalog, mapSeasonEventsToHallMap } from '../assets/scripts/core/systems/HallMapEventMapper';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';

function loadJson<T>(rel: string): T {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const path = require('path') as typeof import('path');
    return JSON.parse(fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')) as T;
}

async function sessionWithHostileWei(): Promise<{ session: GameSession; payloads: RivalSeasonEventsPayload[] }> {
    const session = new GameSession();
    session.setAutoSave(false);
    const world = createRivalWorld();
    await session.setRivals({
        nations: world.nations.map((n) => n.id === 'wei'
            ? { ...n, atWar: true, relation: -100, troops: 50000, resources: { food: 99999, gold: 99999, fame: 50, intel: 100 } }
            : n),
    });
    session.setRandomSource(() => 0);
    const payloads: RivalSeasonEventsPayload[] = [];
    session.setEventEmitter({
        emit: (name: string, payload: unknown) => {
            if (name === GAME_SESSION_EVENTS.RivalSeasonEvents) payloads.push(payload as RivalSeasonEventsPayload);
        },
    });
    return { session, payloads };
}

export function createHallMapSeasonWiringSuite(): TestSuite {
    const suite = new TestSuite('HallMapSeasonWiring');

    suite.test('發出 RivalSeasonEvents 時，本季天下大勢已在事件總線（城旁標記不晚一季）', async () => {
        setWorldTableOnForTest(false);
        try {
            const { session } = await sessionWithHostileWei();
            let atEmit = -1;
            session.setEventEmitter({
                emit: (name: string) => {
                    if (name === GAME_SESSION_EVENTS.RivalSeasonEvents) atEmit = session.peekWorldEvents().length;
                },
            });
            await session.advanceSeason();
            assert.isTrue(atEmit > 0, '沒有發出事件');
            assert.equals(session.peekWorldEvents().length, atEmit);
        } finally {
            setWorldTableOnForTest(null);
        }
    });

    suite.test('他國來犯時，季度推進發出 RivalSeasonEvents（含迎戰結果）', async () => {
        setWorldTableOnForTest(false); // 關著才成立：大地圖開著時舊來攻不開打
        try {
            const { session, payloads } = await sessionWithHostileWei();
            await session.advanceSeason();
            assert.equals(1, payloads.length);
            const wei = payloads[0].events.find((e) => e.nationId === 'wei');
            assert.isTrue(!!wei, '缺魏國事件');
            assert.equals('attack', wei!.kind);
            assert.equals('boolean', typeof wei!.playerWon);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('沒有他國來犯的季度不發事件', async () => {
        const session = new GameSession();
        session.setAutoSave(false);
        session.setRandomSource(() => 0.99);
        let count = 0;
        session.setEventEmitter({ emit: (name: string) => { if (name === GAME_SESSION_EVENTS.RivalSeasonEvents) count++; } });
        await session.advanceSeason();
        assert.equals(0, count);
    });

    return suite;
}
