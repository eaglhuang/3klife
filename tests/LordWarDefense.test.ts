/**
 * 天下戰事守城戰（使用者 12/27）：沿用年終守城關卡，輸了不丟城只扣軍糧，戰果交給天下戰事。
 */
import { setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { lordDefenseFoodLoss, lordDefenseLines, pendingPlayerDefense, withQaLordWar } from '../assets/scripts/core/systems/LordWarDefense';
import { parseDefenseBattleConfig } from '../assets/scripts/core/systems/DefenseBattle';
import table from '../assets/resources/data/world-city-start-owner.v1.json';
import { resolvePlayerDefense } from '../assets/scripts/shared/lords/WorldRules';

const read = (file: string): string => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

/** 曹操勢力打玩家的襄陽 */
function warSave(): unknown {
    return {
        worldCities: { xiangyang: { ownerId: 'player', garrison: 100 } },
        worldWars: [{ warId: 'w1', attackerId: 'wei', defenderId: 'player', cityId: 'xiangyang', startSeason: 1, attackerTroops: 500, officerIds: [], allies: [], rounds: [] }],
    };
}

export function createLordWarDefenseSuite(): TestSuite {
    const suite = new TestSuite('LordWarDefense (天下戰事守城戰)');

    suite.test('軍糧扣現有的 15%、最多 200；不扣成負數', () => {
        const config = parseDefenseBattleConfig(JSON.parse(read('assets/resources/data/defense-battle.json')));
        const loss = (food: number): number => lordDefenseFoodLoss(food, config.lordWarFoodLossRatio, config.lordWarFoodLossMax);
        assert.equals(45, loss(300));
        assert.equals(180, loss(1200));
        assert.equals(200, loss(5000));
        assert.equals(0, loss(0));
        assert.equals(0, loss(-10));
    });

    suite.test('只挑打玩家、還沒結束、城還在玩家手上的戰事', () => {
        const war = (warId: string, extra: object): never => ({ warId, attackerId: 'a', defenderId: 'player', cityId: 'c1', startSeason: 1, attackerTroops: 1, officerIds: [], allies: [], rounds: [], ...extra }) as never;
        const cities = { c1: { ownerId: 'player' }, c2: { ownerId: 'b' } } as never;
        assert.equals(null, pendingPlayerDefense([war('w1', { outcome: 'repelled' }), war('w2', { defenderId: 'b' }), war('w3', { cityId: 'c2' })], cities));
        assert.equals('w4', pendingPlayerDefense([war('w5', { startSeason: 3 }), war('w4', { startSeason: 2 })], cities)!.warId);
    });

    suite.test('兩家同時圍城：第一家先不理，換問第二家；都不理就不問', () => {
        const war = (warId: string, startSeason: number): never => ({ warId, attackerId: 'wei', defenderId: 'player', cityId: 'c1', startSeason, attackerTroops: 1, officerIds: [], allies: [], rounds: [] }) as never;
        const wars = [war('w2', 2), war('w1', 1)];
        const cities = { c1: { ownerId: 'player' } } as never;
        assert.equals('w1', pendingPlayerDefense(wars, cities)!.warId);
        assert.equals('w2', pendingPlayerDefense(wars, cities, new Set(['w1']))!.warId);
        assert.equals(null, pendingPlayerDefense(wars, cities, new Set(['w1', 'w2'])));
    });

    suite.test('兩家同時圍城：session 依略過清單給下一場，大廳接線是一組代號', () => {
        const world = table as unknown as { worldTableOn: boolean };
        const before = world.worldTableOn;
        world.worldTableOn = true;
        try {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([]));
            const save = warSave() as { worldWars: object[] };
            save.worldWars.push({ ...save.worldWars[0], warId: 'w2', attackerId: 'shu', startSeason: 2 });
            (session as any)._worldSave = save;
            assert.equals('w1', session.pendingLordDefense()!.warId);
            assert.equals('w2', session.pendingLordDefense(new Set(['w1']))!.warId);
        } finally { world.worldTableOn = before; }
        const lobby = read('assets/scripts/ui/scenes/LobbyScene.ts');
        assert.isTrue(lobby.includes('pendingLordDefense(this._lordWarSkipped)'));
        assert.isTrue(lobby.includes('this._lordWarSkipped.add(war.warId)'));
    });

    suite.test('守方保城：輸了敵軍收兵、城主不變；不帶參數照舊丟城', () => {
        const state = {
            season: 2,
            lords: { a: { lordId: 'a', troops: 1000, officerIds: [], fallen: false } },
            worldCities: { c1: { ownerId: 'player', garrison: 100 } },
            worldWars: [{ warId: 'w', attackerId: 'a', defenderId: 'player', cityId: 'c1', startSeason: 2, attackerTroops: 500, officerIds: [], allies: [], rounds: [] }],
            worldPacts: {}, worldLordPlans: {}, worldOfficers: {},
        };
        const rules = JSON.parse(read('assets/resources/data/lord-brain.v1.json'));
        const kept = resolvePlayerDefense(JSON.parse(JSON.stringify(state)) as never, 'w', false, 100, rules, 0, true).state;
        assert.equals('player', kept.worldCities.c1.ownerId);
        assert.equals('withdrawn', kept.worldWars[0].outcome);
    });

    suite.test('大地圖總開關關著：沒有守城戰', () => {
        setWorldTableOnForTest(false);
        try {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([]));
            (session as any)._worldSave = warSave();
            assert.equals(null, session.pendingLordDefense());
        } finally { setWorldTableOnForTest(null); }
    });

    for (const [label, result] of [['打輸', 'enemy-win'], ['打贏', 'player-win']] as const) {
        suite.test(`整場結算（${label}）：戰果交給天下戰事、城不丟、不算年終守城、不扣民心`, async () => {
            const world = table as unknown as { worldTableOn: boolean };
            const before = world.worldTableOn;
            world.worldTableOn = true;
            try {
                const session = new GameSession();
                session.setRosterStore(new InMemoryRosterStore([{ id: 'zhao-yun', name: '趙雲', faction: 'player' } as never]));
                (session as any)._worldSave = warSave();
                const war = session.pendingLordDefense()!;
                assert.equals('w1', war.warId);
                assert.isTrue(war.generalId.length > 0);
                const morale = (session as any)._cityEconomy.morale;
                const food = session.military.food;
                const record = await session.recordBattle(['zhao-yun'], result, { lordWar: { warId: 'w1', enemyLossRatio: 0.5, foodLossRatio: 0.15, foodLossMax: 200 } });
                const lost = result === 'enemy-win' ? Math.floor(food * 0.15) : 0;
                assert.equals(lost, record.lordDefense!.foodLost);
                assert.equals('player', (session as any)._worldSave.worldCities.xiangyang.ownerId);
                const ended = session.peekLordWorldWar('w1')!;
                assert.equals(result === 'enemy-win' ? 'withdrawn' : 'repelled', ended.outcome);
                assert.equals(250, ended.rounds[0].attackerLoss);
                assert.equals(null, session.pendingLordDefense());
                assert.equals(0, session.yearEndDefenseYear);
                if (result === 'enemy-win') assert.equals(morale, (session as any)._cityEconomy.morale);
                const again = await session.recordBattle(['zhao-yun'], 'enemy-win', { lordWar: { warId: 'w1', enemyLossRatio: 0, foodLossRatio: 0.15, foodLossMax: 200 } });
                assert.equals(undefined, again.lordDefense);
            } finally { world.worldTableOn = before; }
        });
    }

    suite.test('真機驗收入口：塞一次、打完不重塞', () => {
        const once = withQaLordWar({} as { worldCities?: never; worldWars?: never[] }, { xiangyang: { ownerId: 'shu', garrison: 5 } } as never, 'xiangyang', 3) as any;
        assert.equals('player', once.worldCities.xiangyang.ownerId);
        assert.equals('qa-lord-war', pendingPlayerDefense(once.worldWars, once.worldCities)!.warId);
        const done = { ...once, worldWars: [{ ...once.worldWars[0], outcome: 'repelled' }] };
        assert.isTrue(withQaLordWar(done, done.worldCities, 'xiangyang', 4) === done);
    });

    suite.test('真機驗收入口：非預覽模式不塞戰事', () => {
        const world = table as unknown as { worldTableOn: boolean };
        const before = world.worldTableOn;
        world.worldTableOn = true;
        const g = globalThis as { location?: { search: string } };
        const prev = g.location;
        g.location = { search: '?qaLordWar=1' };
        try {
            const session = new GameSession();
            session.setRosterStore(new InMemoryRosterStore([]));
            assert.equals(null, session.pendingLordDefense());
        } finally { g.location = prev; world.worldTableOn = before; }
    });

    suite.test('結算畫面那一行', () => {
        assert.equals(0, lordDefenseLines(null).length);
        assert.equals('敵軍掠糧收兵，城沒丟｜軍糧 -45', lordDefenseLines({ won: false, foodLost: 45 })[0]);
    });

    return suite;
}
