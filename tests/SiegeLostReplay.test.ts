/**
 * 丟城通知補彈（乙）：丟城事件原本只在記憶體，看到前關遊戲就沒通知。
 * 現在由存檔推「最近一季內丟、還沒奪回的城」，本機記「看過沒」，大廳進場補彈一次。
 */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setWorldTableOnForTest, homeCityId } from '../assets/scripts/core/world/CityStartOwners';
import { citiesLostInSave } from '../assets/scripts/core/systems/PlayerSiegeLoss';
import type { SavedCityLoss } from '../assets/scripts/core/systems/PlayerSiegeLoss';
import { loadSiegeLostSeen, markSiegeLostSeen, unseenSiegeLost } from '../assets/scripts/core/world/WarShowSeen';
import { assert, TestSuite } from './TestRunner';

type Save = { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: { startSeason: number; endSeason?: number; cityId: string }[] };
type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void };

async function withUrl<T>(run: () => Promise<T>): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: '' };
    setPreviewUrlSwitches(false);
    setWorldTableOnForTest(true);
    setV66Switch('siegeCityFall', true);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); setV66Switch('siegeCityFall', null); }
}

async function newSession(): Promise<GameSession> {
    const session = new GameSession(1);
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    return session;
}

/** 開一季後放一場玩家非主城的圍城，不守，跑滿 6 季讓城丟掉，回傳存檔與被丟的城 */
async function lostSave(): Promise<{ snap: Record<string, unknown>; target: string }> {
    return withUrl(async () => {
        const session = await newSession();
        await session.advanceSeason();
        const inner = session as unknown as { _worldSave: Save; _playerCityList(): string[] };
        const home = homeCityId(session.playerHallMapSeat);
        const target = inner._playerCityList().find((id) => id !== home)!;
        inner._worldSave = { ...inner._worldSave, worldWars: [{ warId: `w-${target}`, attackerId: 'wei', defenderId: 'player', cityId: target, startSeason: session.gameTime.totalSeasonsElapsed, attackerTroops: 3000, officerIds: [], allies: [], rounds: [] } as never] };
        for (let i = 0; i < 6; i++) await session.advanceSeason();
        return { snap: JSON.parse(JSON.stringify(session.createSnapshot())) as Record<string, unknown>, target };
    });
}

/** 讀清單一律在圍城開關開著的夾具裡做（否則讀到的是預設關的空清單） */
async function lostList(session: GameSession): Promise<SavedCityLoss[]> {
    return withUrl(async () => session.peekSavedCitiesLost());
}

/** 強制關掉丟城開關（模擬預設關）跑一段，結束還原 */
async function withSiegeOff<T>(run: () => Promise<T>): Promise<T> {
    setV66Switch('siegeCityFall', false);
    try { return await run(); } finally { setV66Switch('siegeCityFall', null); }
}

async function loadInto(snap: Record<string, unknown>): Promise<GameSession> {
    return withUrl(async () => {
        const session = await newSession();
        await session.applySnapshot(snap as never);
        return session;
    });
}

function memoryStorage(): Storage {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
}

export function createSiegeLostReplaySuite(): TestSuite {
    const suite = new TestSuite('SiegeLostReplay (丟城通知補彈)');

    suite.test('存讀後仍出一次：讀檔後由存檔推得到丟的城；本機沒記就算未看，看過後再讀不再出', async () => {
        const { snap, target } = await lostSave();
        const store = memoryStorage();
        const session = await loadInto(snap);
        const season = session.gameTime.totalSeasonsElapsed;
        const list = await lostList(session);
        assert.equals(1, list.length, '存檔推得一筆');
        assert.equals(target, list[0].cityId);
        assert.equals('wei', list[0].nationId);
        const first = unseenSiegeLost(list, loadSiegeLostSeen(store, session.clanUuid, season));
        assert.equals(1, first.length, '第一次進場出一次');
        markSiegeLostSeen(store, session.clanUuid, season, first.map((c) => c.key));
        const again = await loadInto(snap);
        const second = unseenSiegeLost(await lostList(again), loadSiegeLostSeen(store, again.clanUuid, again.gameTime.totalSeasonsElapsed));
        assert.equals(0, second.length, '看過不再出');
    });

    suite.test('換季路徑彈過也標記：換季當下記下的看過，之後讀檔進場不重複', async () => {
        const { snap } = await lostSave();
        const store = memoryStorage();
        const session = await loadInto(snap);
        const season = session.gameTime.totalSeasonsElapsed;
        markSiegeLostSeen(store, session.clanUuid, season, (await lostList(session)).map((c) => c.key));
        const unseen = unseenSiegeLost(await lostList(session), loadSiegeLostSeen(store, session.clanUuid, season));
        assert.equals(0, unseen.length, '換季路徑已標記，進場不補彈');
    });

    suite.test('預設關時，讀舊存檔不補彈丟城通知', async () => {
        const { snap } = await lostSave();
        const session = await withSiegeOff(async () => {
            const s = await newSession();
            await s.applySnapshot(snap as never);
            return s;
        });
        assert.equals(0, await withSiegeOff(async () => session.peekSavedCitiesLost().length), '預設關不補彈');
    });

    suite.test('奪回後不出：城已回到玩家手上就不列', async () => {
        const { snap, target } = await lostSave();
        const cities = (snap as unknown as Save).worldCities;
        cities[target] = { ...cities[target], ownerId: 'player' };
        const session = await loadInto(snap);
        assert.equals(0, (await lostList(session)).length, '奪回後不出');
    });

    suite.test('舊紀錄不出：丟城超過一季的不補彈（只補最近一季內）', async () => {
        const { snap, target } = await lostSave();
        const wars = (snap as unknown as Save).worldWars!;
        const session = await loadInto(snap);
        const elapsed = session.gameTime.totalSeasonsElapsed;
        const old = wars.map((w) => (w.cityId === target ? { ...w, endSeason: elapsed - 3 } : w));
        assert.equals(0, citiesLostInSave(old as never, { [target]: { ownerId: 'wei' } }, elapsed).length, '丟城超過一季不補');
        assert.equals(1, citiesLostInSave(wars as never, { [target]: { ownerId: 'wei' } }, elapsed).length, '最近一季內要補（對照）');
    });

    return suite;
}
