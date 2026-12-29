/**
 * siegeCityFall 獨立開關（V66Switches）：放著不應戰會丟城。預設開；?siegeCityFall=0 關、=1 開。
 * 條件是「siegeCityFall 開 或 rivalGrowth 開」；rivalGrowth 沒開時兵糧不成長、沒有霸主新聞。
 */
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { createRivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { rivalGrowthFlagged } from '../assets/scripts/core/systems/RivalGrowth';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import { cityCanFall } from '../assets/scripts/core/systems/PlayerSiegeLoss';
import { setV66Switch, V66_DEFAULTS, v66On } from '../assets/scripts/core/systems/V66Switches';
import { setWorldTableOnForTest, homeCityId } from '../assets/scripts/core/world/CityStartOwners';
import { assert, TestSuite } from './TestRunner';

type Save = { worldCities: Record<string, { ownerId: string; garrison: number }>; worldWars?: unknown[] };

/** null＝公開版（不帶任何網址、預覽關）；字串＝預覽版帶這串網址 */
async function withUrl<T>(search: string | null, run: () => Promise<T>): Promise<T> {
    const g = globalThis as { location?: unknown };
    const was = g.location;
    g.location = { search: search ?? '' };
    setPreviewUrlSwitches(search !== null);
    setWorldTableOnForTest(true);
    setV66Switch('siegeCityFall', null);
    try { return await run(); } finally { g.location = was; setPreviewUrlSwitches(false); setWorldTableOnForTest(null); setV66Switch('siegeCityFall', null); }
}

/** 固定種子開局，和 RivalGrowth 測試同一種寫法 */
async function newSession(): Promise<GameSession> {
    const session = new GameSession(1);
    session.setAutoSave(false);
    await session.setRivals(createRivalWorld());
    session.setRandomSource(() => 0.5);
    return session;
}

const war = (cityId: string, over = {}) => ({ warId: `w-${cityId}`, attackerId: 'wei', defenderId: 'player', cityId, startSeason: 10, attackerTroops: 500, officerIds: [], allies: [], rounds: [] as never[], ...over });

/** 開一季後，從玩家城裡挑一座（outer＝非主城；home＝主城）直接放一場不應戰的圍城，從本季開始算 */
async function besiege(session: GameSession, which: 'outer' | 'home'): Promise<string> {
    await session.advanceSeason();
    const inner = session as unknown as { _worldSave: Save; _playerCityList(): string[] };
    const home = homeCityId(session.playerHallMapSeat);
    const target = which === 'home' ? home : inner._playerCityList().find((id) => id !== home)!;
    inner._worldSave = { ...inner._worldSave, worldWars: [war(target, { startSeason: session.gameTime.totalSeasonsElapsed, attackerTroops: 3000 })] };
    return target;
}

/** 逐季記下倒數（每季換季前記一次），跑完回報最後的城主 */
async function siegeCountdown(session: GameSession, target: string, seasons: number): Promise<{ owner: string; left: number[] }> {
    const inner = session as unknown as { _worldSave: Save };
    const left: number[] = [];
    for (let q = 0; q < seasons; q++) {
        left.push(session.peekPlayerSieges().find((s) => s.cityId === target)?.seasonsLeft ?? -1);
        await session.advanceSeason();
    }
    return { owner: inner._worldSave.worldCities[target].ownerId, left };
}

export function createSiegeCityFallSuite(): TestSuite {
    const suite = new TestSuite('SiegeCityFall (siegeCityFall 獨立開關)');

    suite.test('?siegeCityFall=1 開：放著不應戰第 6 季丟城；倒數、丟城清單、可奪回都有值', () => withUrl('?siegeCityFall=1', async () => {
        assert.isFalse(V66_DEFAULTS.siegeCityFall, '預設關');
        assert.isTrue(v66On('siegeCityFall'), '=1 開');
        const session = await newSession();
        const target = await besiege(session, 'outer');
        assert.isTrue(session.peekPlayerSieges().some((s) => s.cityId === target), '圍城倒數有值');
        const { owner, left } = await siegeCountdown(session, target, 6);
        assert.equals('6,5,4,3,2,1', left.join());
        assert.equals('wei', owner, '第 6 季丟給圍城的諸侯');
        assert.equals(target, session.peekCitiesLost()[0]?.cityId, '丟城清單有值');
        assert.isTrue(session.citiesToRetake('wei').includes(target), '可奪回');
    }));

    suite.test('預設關時，不應戰不丟城（公開版不帶網址）', () => withUrl(null, async () => {
        assert.isFalse(V66_DEFAULTS.siegeCityFall, '預設關');
        assert.isFalse(v66On('siegeCityFall', ''), '公開版讀預設關');
        const session = await newSession();
        const target = await besiege(session, 'outer');
        assert.equals(0, session.peekPlayerSieges().length, '沒有倒數');
        const { owner } = await siegeCountdown(session, target, 6);
        assert.equals('player', owner, '放著不應戰，城還是玩家的');
        assert.equals(0, session.peekCitiesLost().length, '沒有丟城清單');
    }));

    suite.test('?siegeCityFall=0：同一局面不丟城，倒數與丟城清單都沒有', () => withUrl('?siegeCityFall=0', async () => {
        assert.isFalse(v66On('siegeCityFall'), '=0 關');
        const session = await newSession();
        const target = await besiege(session, 'outer');
        assert.equals(0, session.peekPlayerSieges().length, '沒有倒數');
        const { owner } = await siegeCountdown(session, target, 6);
        assert.equals('player', owner, '城還在');
        assert.equals(0, session.peekCitiesLost().length);
        assert.equals(0, session.citiesToRetake('wei').length);
    }));

    suite.test('?siegeCityFall=1 在預覽版開（rivalGrowth 沒開也丟）', () => withUrl('?siegeCityFall=1', async () => {
        assert.isTrue(v66On('siegeCityFall'), '=1 開');
        const session = await newSession();
        const target = await besiege(session, 'outer');
        const { owner } = await siegeCountdown(session, target, 6);
        assert.equals('wei', owner);
    }));

    suite.test('條件是 siegeCityFall 或 rivalGrowth：?siegeCityFall=0&rivalGrowth=1 仍丟城', () => withUrl('?siegeCityFall=0&rivalGrowth=1', async () => {
        assert.isTrue(rivalGrowthFlagged('?siegeCityFall=0&rivalGrowth=1'));
        const session = await newSession();
        const target = await besiege(session, 'outer');
        const { owner } = await siegeCountdown(session, target, 6);
        assert.equals('wei', owner);
    }));

    suite.test('rivalGrowth 沒開：丟城照跑，但兵糧不成長（無掛鉤）、沒有霸主新聞', () => withUrl('?siegeCityFall=1', async () => {
        assert.isFalse(rivalGrowthFlagged(''));
        const session = await newSession();
        const target = await besiege(session, 'outer');
        assert.isTrue((session as unknown as { _rivalSurge(): unknown })._rivalSurge() === undefined, '沒有兵糧掛鉤');
        const { owner } = await siegeCountdown(session, target, 6);
        assert.equals('wei', owner);
        const news = session.peekHegemonNews();
        assert.equals(0, news.rises.length + news.destroyed.length, '沒有占城新聞或滅國新聞');
        assert.isTrue(news.border === undefined, '沒有接壤彈窗');
    }));

    suite.test('起始城（主城）不丟：開著也放著不守，期滿仍是玩家的；最後一城也不丟', () => withUrl('?siegeCityFall=1', async () => {
        const session = await newSession();
        const home = await besiege(session, 'home');
        assert.isFalse(session.peekPlayerSieges().some((s) => s.cityId === home), '主城不列倒數');
        const { owner } = await siegeCountdown(session, home, 6);
        assert.equals('player', owner);
        assert.isFalse(cityCanFall(war('a'), { a: { ownerId: 'player' } }, 'home'), '最後一城不丟');
    }));

    // 甲：舊存檔進行中的圍城（siegeCityFall 關時存的，讀檔用預設開）
    const oldSaveLoad = async (seasonsAfter: number, startBack: number): Promise<{ target: string; owner: string[]; left: number[]; defended: string | null; loaded: string }> => {
        const snap = await withUrl('?siegeCityFall=0', async () => {
            const session = await newSession();
            const t = await besiege(session, 'outer');
            for (let i = 0; i < seasonsAfter; i++) await session.advanceSeason();
            const raw = JSON.parse(JSON.stringify(session.createSnapshot())) as { worldWars: { startSeason: number; cityId: string }[]; worldCities: Record<string, { ownerId: string }> };
            raw.worldWars = raw.worldWars.map((w) => ({ ...w, startSeason: w.startSeason - startBack }));
            return { raw, t };
        });
        return withUrl('?siegeCityFall=1', async () => {
            const session = await newSession();
            await session.applySnapshot(snap.raw as unknown as Parameters<GameSession['applySnapshot']>[0]);
            const left: number[] = [];
            const owner: string[] = [];
            const target = snap.t;
            const pendingBefore = session.pendingLordDefense();
            left.push(session.peekPlayerSieges().find((s) => s.cityId === target)?.seasonsLeft ?? -1);
            const defended = pendingBefore?.cityId ?? null;
            for (let q = 0; q < 8; q++) {
                owner.push((session as unknown as { _worldSave: Save })._worldSave.worldCities[target].ownerId);
                if (owner[owner.length - 1] !== 'player') break;
                if (q > 0) left.push(session.peekPlayerSieges().find((s) => s.cityId === target)?.seasonsLeft ?? -1);
                await session.advanceSeason();
            }
            const loaded = session.peekCitiesLost()[0]?.cityId ?? '';
            return { target, owner, left, defended, loaded };
        });
    };

    suite.test('甲 舊存檔（只剩最後 1 季）：讀檔後有倒數 1、可應戰；換季前沒丟，不應戰換季後才丟', async () => {
        const r = await oldSaveLoad(5, 0);
        assert.equals(r.target, r.defended, '讀檔後拿得到應戰入口');
        assert.equals('1', r.left.join(), '倒數 1');
        assert.equals('player,wei', r.owner.join(), '換季前還是玩家的，換一次季才丟');
        assert.equals(r.target, r.loaded, '丟城清單有值');
    });

    suite.test('甲 舊存檔（一般，倒數滿 6 季）：讀檔後倒數 6 可見；前 5 次換季沒丟，第 6 次才丟', async () => {
        const r = await oldSaveLoad(0, 0);
        assert.equals(r.target, r.defended, '讀檔後拿得到應戰入口');
        assert.equals('6,5,4,3,2,1', r.left.join(), '倒數逐季減');
        assert.equals('player,player,player,player,player,player,wei', r.owner.join(), '前 5 次換季沒丟，第 6 次才丟');
    });

    suite.test('甲 舊存檔（滿期已過：存檔 startSeason 夾到 0，本季已滿 6 季）：讀檔後倒數顯示 1、可應戰；換季後才丟', async () => {
        const r = await oldSaveLoad(5, 1);
        assert.equals(r.target, r.defended, '讀檔後拿得到應戰入口');
        assert.equals('1', r.left.join(), '倒數下限 1');
        assert.equals('player,wei', r.owner.join(), '換季前沒丟，換季後丟');
    });

    return suite;
}
