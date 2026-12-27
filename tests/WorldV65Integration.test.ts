/**
 * WorldV65Integration — 大地圖 v65 整合：守城戰戰果與城主字串（開關關著只記城主）。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore, type RivalSeasonEventsPayload } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { decodeCityOwners, startCityOwners } from '../assets/scripts/core/world/WorldCityOwnerCode';

/** 曹操勢力打玩家的襄陽，打的是 w1 */
function warSave(): unknown {
    return {
        worldCities: { xiangyang: { ownerId: 'player', garrison: 100 } },
        worldWars: [{ warId: 'w1', attackerId: 'wei', defenderId: 'player', cityId: 'xiangyang', startSeason: 1, attackerTroops: 500, officerIds: [], allies: [], rounds: [] }],
    };
}

function newSession(): GameSession {
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([{ id: 'zhao-yun', name: '趙雲', faction: 'player' } as never]));
    return s;
}

export function createWorldV65IntegrationSuite(): TestSuite {
    const suite = new TestSuite('WorldV65Integration (大地圖 v65 整合)');

    suite.test('守城戰輸：城不丟、軍糧扣 15% 且最多 200、戰果寫出、進演出佇列', async () => {
        setWorldTableOnForTest(true);
        try {
            const s: any = newSession();
            s._worldSave = warSave();
            s._military = { ...s._military, food: 5000 };
            const war = s.pendingLordDefense()!;
            assert.equals('w1', war.warId);
            const rec = await s.recordBattle(['zhao-yun'], 'enemy-win', { lordWar: { warId: war.warId, enemyLossRatio: 0.5, foodLossRatio: 0.15, foodLossMax: 200 } });
            assert.equals(200, rec.lordDefense!.foodLost);
            assert.equals(4800, s.military.food);
            assert.equals('player', s._worldSave.worldCities.xiangyang.ownerId);
            const ended = s.peekLordWorldWar('w1')!;
            assert.equals('withdrawn', ended.outcome);
            assert.equals(250, ended.rounds[0].attackerLoss);
            assert.isTrue(s.peekLordWorldEvents().length > 0);
            assert.equals(null, s.pendingLordDefense());
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('守城戰贏：不扣軍糧、城留在玩家手上、戰果進演出佇列', async () => {
        setWorldTableOnForTest(true);
        try {
            const s: any = newSession();
            s._worldSave = warSave();
            s._military = { ...s._military, food: 5000 };
            const foodBefore = s.military.food;
            const rec = await s.recordBattle(['zhao-yun'], 'player-win', { lordWar: { warId: 'w1', enemyLossRatio: 0.5, foodLossRatio: 0.15, foodLossMax: 200 } });
            assert.equals(0, rec.lordDefense!.foodLost);
            assert.isTrue(s.military.food >= foodBefore);
            assert.equals('repelled', s.peekLordWorldWar('w1')!.outcome);
            assert.isTrue(s.peekLordWorldEvents().length > 0);
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('大地圖關著：玩家打下城只記城主字串，諸侯行動與宣戰不啟動', async () => {
        setWorldTableOnForTest(false);
        try {
            const s: any = newSession();
            const cityId: string = s._captureCity('wei', { territoryGained: true });
            assert.isTrue(!!cityId);
            assert.isTrue(!s._worldSave.worldCities || Object.keys(s._worldSave.worldCities).length === 0);
            assert.equals('player', s._cityOwnerCode[cityId]);
            const snap = s.createSnapshot(new Date(0));
            assert.equals('player', decodeCityOwners(snap.worldCityOwners, startCityOwners(s.playerHallMapSeat))![cityId]);
            await s.advanceSeason();
            await s.advanceSeason();
            assert.equals(0, (s._worldSave.worldWars ?? []).length);
            assert.equals(0, s.peekLordWorldEvents().length);
            assert.equals(null, s.pendingLordDefense());
        } finally { setWorldTableOnForTest(null); }
    });

    /** 全部勢力對玩家交戰、交情最差、兵糧充足：舊路會擲骰來攻，新路只看節奏規則 */
    async function hostileSession(payloads: RivalSeasonEventsPayload[]): Promise<GameSession> {
        const s = newSession();
        s.setAutoSave(false);
        s.setRandomSource(() => 0);
        const world = createRivalWorld();
        await s.setRivals({
            nations: world.nations.map((n) => ({ ...n, atWar: true, relation: -100, allied: false, troops: 50000, resources: { food: 99999, gold: 99999, fame: 50, intel: 100 } })),
        });
        s.setEventEmitter({
            emit: (name: string, payload: unknown) => {
                if (name === GAME_SESSION_EVENTS.RivalSeasonEvents) payloads.push(payload as RivalSeasonEventsPayload);
            },
        });
        return s;
    }

    suite.test('大地圖開著跑 10 年：舊來攻 0 次；諸侯打玩家只走新路，第一年不來、不連兩季、每年每家不超過 2 次', async () => {
        setWorldTableOnForTest(true);
        try {
            const payloads: RivalSeasonEventsPayload[] = [];
            const s = await hostileSession(payloads);
            for (let i = 0; i < 40; i++) await s.advanceSeason();
            const oldAttacks = payloads.reduce((n, p) => n + p.events.filter((e) => e.kind === 'attack').length, 0);
            assert.equals(0, oldAttacks);
            const wars = s.peekLordWorldWars().filter((w) => w.attackerId !== 'player' && w.defenderId === 'player');
            assert.isTrue(wars.length > 0, '新路應有諸侯打玩家（否則測試沒有意義）');
            const byLord: Record<string, number[]> = {};
            for (const w of wars) (byLord[w.attackerId] ??= []).push(w.startSeason);
            for (const lord of Object.keys(byLord)) {
                const seasons = byLord[lord].slice().sort((a, b) => a - b);
                assert.isTrue(seasons.every((x) => x >= 4), `${lord} 第一年不來`);
                for (let i = 1; i < seasons.length; i++) assert.isTrue(seasons[i] - seasons[i - 1] >= 2, `${lord} 不連兩季`);
                for (let y = 0; y < 10; y++) assert.isTrue(seasons.filter((x) => Math.floor(x / 4) === y).length <= 2, `${lord} 一年不超過 2 次`);
            }
        } finally { setWorldTableOnForTest(null); }
    });

    suite.test('大地圖關著：舊來攻照常出現，諸侯打玩家的新路不啟動', async () => {
        setWorldTableOnForTest(false);
        try {
            const payloads: RivalSeasonEventsPayload[] = [];
            const s = await hostileSession(payloads);
            await s.advanceSeason();
            const attacks = payloads.reduce((n, p) => n + p.events.filter((e) => e.kind === 'attack').length, 0);
            assert.isTrue(attacks > 0, '關著時舊來攻應照常');
            assert.equals(0, s.peekLordWorldWars().length);
        } finally { setWorldTableOnForTest(null); }
    });

    return suite;
}
