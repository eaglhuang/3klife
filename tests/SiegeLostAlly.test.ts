/**
 * 丟城作廢待命盟軍（總PM 裁 A）：換季的諸侯 tick 丟掉玩家一座城，待命盟軍（_pendingAlly，全局一位）當下作廢；
 * 不寫冷卻、不寫次數；玩家看得到一句說明。沒丟城照常帶上場。不加存檔欄位：待命本來就不進存檔。
 */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setWorldTableOnForTest, homeCityId } from '../assets/scripts/core/world/CityStartOwners';
import { allyDroppedReportLines } from '../assets/scripts/core/systems/SiegeText';
import { assert, TestSuite } from './TestRunner';

type Save = { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown[] };
type Inner = { _worldSave: Save; _playerCityList(): string[]; _pendingAlly: unknown; _allyAid: { history: unknown[]; generalCooldowns: unknown } };

async function withUrl<T>(run: () => Promise<T>): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: '' };
    setPreviewUrlSwitches(false);
    setWorldTableOnForTest(true);
    setV66Switch('siegeCityFall', null);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); setV66Switch('siegeCityFall', null); }
}

async function newSession(): Promise<GameSession> {
    const session = new GameSession(1);
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    return session;
}

const war = (cityId: string, over = {}) => ({ warId: `w-${cityId}`, attackerId: 'wei', defenderId: 'player', cityId, startSeason: 10, attackerTroops: 500, officerIds: [], allies: [], rounds: [] as never[], ...over });

/** 開一季後放一場不應戰的圍城（非主城），從本季開始算。攻城者用吳（待命盟友是魏；已結盟的魏不會攻玩家，見 endWarsWithAllies） */
async function besiege(session: GameSession): Promise<string> {
    await session.advanceSeason();
    const inner = session as unknown as Inner;
    const home = homeCityId(session.playerHallMapSeat);
    const target = inner._playerCityList().find((id) => id !== home)!;
    inner._worldSave = { ...inner._worldSave, worldWars: [war(target, { attackerId: 'wu', startSeason: session.gameTime.totalSeasonsElapsed, attackerTroops: 3000 })] };
    return target;
}

/** 待命盟軍（直接塞，和 FallenPendingAlly 測試同一寫法）；魏要先標記為已結盟，否則換季會當成過期盟約作廢 */
function setPending(session: GameSession): void {
    const rivals = session as unknown as { _rivals: { nations: Array<{ id: string; allied: boolean; atWar: boolean }> } };
    rivals._rivals = { ...rivals._rivals, nations: rivals._rivals.nations.map((n) => (n.id === 'wei' ? { ...n, allied: true, atWar: false } : n)) } as never;
    (session as unknown as Inner)._pendingAlly = { nationId: 'wei', generalId: 'g-ally', generalName: '甲盟', troop: 'cavalry', nationTroops: 3000 };
}

/** 跑到圍城到期丟城為止（最多 8 季） */
async function runUntilLost(session: GameSession, target: string): Promise<string> {
    const inner = session as unknown as Inner;
    for (let q = 0; q < 8; q++) {
        await session.advanceSeason();
        if (inner._worldSave.worldCities[target].ownerId !== 'player') return inner._worldSave.worldCities[target].ownerId;
    }
    return inner._worldSave.worldCities[target].ownerId;
}

async function roundTrip(session: GameSession): Promise<GameSession> {
    const raw = JSON.parse(JSON.stringify(session.createSnapshot())) as Parameters<GameSession['applySnapshot']>[0];
    const again = await newSession();
    await again.applySnapshot(raw);
    return again;
}

export function createSiegeLostAllySuite(): TestSuite {
    const suite = new TestSuite('SiegeLostAlly（丟城作廢待命盟軍）');

    suite.test('丟城→待命盟軍作廢，不寫冷卻與次數，玩家有一句說明', () => withUrl(async () => {
        const session = await newSession();
        const inner = session as unknown as Inner;
        const target = await besiege(session);
        setPending(session);
        const historyBefore = inner._allyAid.history.length;
        const cooldownsBefore = JSON.stringify(inner._allyAid.generalCooldowns);
        const owner = await runUntilLost(session, target);
        assert.equals('wu', owner, '圍城到期丟給諸侯');
        assert.equals(null, session.pendingAlly, '待命盟軍作廢');
        assert.isTrue(inner._pendingAlly === null, '內部也清空');
        assert.equals(historyBefore, inner._allyAid.history.length, '不寫次數');
        assert.equals(cooldownsBefore, JSON.stringify(inner._allyAid.generalCooldowns), '不寫冷卻');
        const notice = session.peekAllyDroppedNotice();
        assert.isTrue(notice !== null, '有說明');
        assert.equals('wei', notice?.nationId ?? '', '說明帶出是哪家');
        assert.equals('甲盟', notice?.generalName ?? '', '說明帶出是誰');
        const line = allyDroppedReportLines(notice, (_k, zh, ...a) => zh.replace(/\{(\d)\}/g, (_m, i) => String(a[Number(i)] ?? ''))).join('');
        assert.isTrue(line.includes('甲盟'), '季報那一句寫得出武將名');
    }));

    suite.test('沒丟城→待命盟軍照常帶上場，沒有說明', () => withUrl(async () => {
        const session = await newSession();
        setPending(session);
        await session.advanceSeason();
        await session.advanceSeason();
        assert.equals(0, session.peekCitiesLost().length, '這段沒丟城');
        assert.isTrue(session.pendingAlly !== null, '還在待命');
        assert.equals(null, session.peekAllyDroppedNotice(), '沒有說明');
    }));

    suite.test('存讀：丟城後存讀不復活、冷卻歷史未變', () => withUrl(async () => {
        const session = await newSession();
        const inner = session as unknown as Inner;
        const target = await besiege(session);
        setPending(session);
        const owner = await runUntilLost(session, target);
        assert.equals('wu', owner);
        const historyBefore = inner._allyAid.history.length;
        const cooldownsBefore = JSON.stringify(inner._allyAid.generalCooldowns);
        const again = await roundTrip(session);
        const innerAgain = again as unknown as Inner;
        assert.equals(null, again.pendingAlly, '讀檔後不復活');
        assert.equals(historyBefore, innerAgain._allyAid.history.length, '歷史次數不變');
        assert.equals(cooldownsBefore, JSON.stringify(innerAgain._allyAid.generalCooldowns), '冷卻不變');
    }));

    suite.test('存讀：丟城前存讀後行為照現況＝待命不保留', () => withUrl(async () => {
        const session = await newSession();
        setPending(session);
        const again = await roundTrip(session);
        assert.equals(null, again.pendingAlly, '現況：讀檔後待命不保留');
        await again.advanceSeason();
        assert.equals(null, again.pendingAlly, '換季後仍是空的');
    }));

    return suite;
}
