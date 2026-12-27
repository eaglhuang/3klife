/** 重開遊戲、重進大廳、沒播演出時，大地圖的城池歸屬都要和一路玩下來相同（PROG-2-12627）。 */
import { resources } from 'cc';
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from '../TestRunner';
import { getParadeAboutYou } from '../../assets/scripts/core/world/ParadeAboutYou';
import { peekSeasonWorldNews } from '../../assets/scripts/core/world/SeasonWorldNews';
import { setWorldTableOnForTest } from '../../assets/scripts/core/world/CityStartOwners';

const RES = path.join(__dirname, '..', '..', 'assets', 'resources');
const MOUNT = '../../assets/scripts/ui/world/SeasonCycleMount';
type Sink = ((ctx: { seasonIndex: number }) => void) | null;
/** 不直接 import 型別：會把整個地圖面板拉進測試型別檢查，cc 測試替身沒有那些成員 */
interface Mount {
    mountSeasonAutoShow(session: FakeSession, entry: FakeMap, onWorldReport?: undefined, canShow?: () => boolean, randomEvents?: boolean): void;
}

/** 重新載入模組＝重開遊戲（模組內的狀態全部歸零） */
function boot(): Mount {
    delete require.cache[require.resolve(MOUNT)];
    return require(MOUNT) as Mount;
}

/** 假的大地圖：和真的一樣，播演出時逐城換主，同步時整份換掉 */
class FakeMap {
    isSeasonShowRunning = false;
    forced: Record<string, string> = {};
    shows = 0;
    /** 演出中易主的城 */
    taken: string[] = [];
    /** 演出開始時地圖上的歸屬 */
    atShowStart: Record<string, string> = {};
    openSeasonShow(input: { graded: { event: { kind: string; cityId?: string; actorIds?: string[] } }[] }): unknown {
        this.shows++;
        this.atShowStart = { ...this.forced };
        for (const g of input.graded) {
            if (g.event.kind !== 'city_captured' && g.event.kind !== 'defection') continue;
            this.taken.push(g.event.cityId!);
            this.forced = { ...this.forced, [g.event.cityId!]: g.event.actorIds![0] };
        }
        return {};
    }
    events: readonly { kind: string; season: number }[] = [];
    setCityRecentEvents(records: readonly { kind: string; season: number }[]): void { this.events = records; }
    syncCityOwners(owners: Record<string, string>): void {
        this.forced = { ...owners };
    }
    /** 和開局不同的城；換走又換回來的城不算 */
    changed(): string {
        return Object.keys(this.forced).filter((c) => this.forced[c] !== START[c]).sort().map((c) => `${c}:${this.forced[c]}`).join(',');
    }
}

let START: Readonly<Record<string, string>> = {};

class FakeSession {
    sink: Sink = null;
    playerHallMapSeat = 'yan';
    rivals = { nations: [{ id: 'shu', relation: 80, allied: true }, { id: 'wei', relation: -100, allied: false }, { id: 'wu', relation: 0, allied: false }] };
    constructor(public clanUuid: string, public seasonsElapsed = 0) {}
    setSeasonWorldSink(sink: Sink): void { this.sink = sink; }
    swornState(): { pacts: never[] } { return { pacts: [] }; }
    advance(): void {
        const s = this.seasonsElapsed++;
        this.sink?.({ seasonIndex: s });
    }
}

/** 這個檔測的是亂數事件的換色／紀錄機制，掛載時明確開啟亂數（正式預設見 SEASON_RANDOM_EVENTS_SHOW） */
function mountLive(mod: Mount, session: FakeSession, entry: FakeMap, onWorldReport?: undefined, canShow?: () => boolean): void {
    mod.mountSeasonAutoShow(session, entry, onWorldReport, canShow, true);
}

const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

async function play(seasons: number, uuid = 'clan-a', canShow = (): boolean => true): Promise<{ mod: Mount; map: FakeMap; session: FakeSession }> {
    const mod = boot();
    const map = new FakeMap();
    const session = new FakeSession(uuid);
    mountLive(mod, session, map, undefined, canShow);
    await settle();
    for (let i = 0; i < seasons; i++) session.advance();
    return { mod, map, session };
}

export function createSeasonOwnerRestoreSuite(): TestSuite {
    const suite = new TestSuite('SeasonOwnerRestore');
    const holder = resources as unknown as { load: unknown };
    const original = holder.load;
    let restoreOwners: boolean | undefined = true;
    let aboutYouFirst = false;
    const readJson = (p: string): unknown => {
        const json = JSON.parse(fs.readFileSync(path.join(RES, `${p}.json`), 'utf8'));
        return p === 'data/season-show-tuning' && restoreOwners !== undefined ? { ...json, restoreOwners, aboutYouFirst } : json;
    };
    const it = (name: string, run: () => Promise<void>): void => { suite.test(name, async () => {
        const { buildSeasonCycleWorld } = await import('../../assets/scripts/core/world/SeasonCycleWorld');
        START = buildSeasonCycleWorld(
            readJson('data/world-geo.v1') as never,
            (readJson('data/hall-map/hall-map-events') as { nationSeats: Record<string, string> }).nationSeats,
            (readJson('data/world-city-owner.v1') as { overrides: Record<string, string> }).overrides,
        ).startOwners;
        holder.load = (p: string, _type: unknown, done: (err: unknown, asset: unknown) => void): void => done(null, { json: readJson(p) });
        // 還原歸屬只在開局城主表關著時成立（restore = restoreOwners && !worldTableOn）；表開著時地圖以表為準，本檔固定關著
        setWorldTableOnForTest(false);
        try {
            await run();
        } finally {
            setWorldTableOnForTest(null);
            holder.load = original;
            restoreOwners = true;
            aboutYouFirst = false;
        }
    }); };

    it('正式預設（不傳亂數旗標）：四季下來大地圖不換色，城池歸屬不變', async () => {
        const mod = boot();
        const map = new FakeMap();
        const session = new FakeSession('clan-default-off');
        mod.mountSeasonAutoShow(session, map);
        await settle();
        for (let i = 0; i < 4; i++) session.advance();
        assert.equals('', map.changed(), '正式路徑預設只演真實紀錄，不換城旗');
    });

    it('直式沒播演出：每季大事寫進小報，最多 3 則、句子完整；橫式播了演出就不重複寫', async () => {
        for (const uuid of ['clan-a', 'clan-b', 'clan-c']) {
            const { session } = await play(0, uuid, () => false);
            let filled = 0;
            for (let s = 0; s < 24; s++) {
                session.advance();
                const lines = peekSeasonWorldNews(uuid, s);
                if (lines.length > 0) filled++;
                assert.isTrue(lines.length <= 3, `第 ${s} 季 ${lines.length} 則`);
                for (const l of lines) assert.isFalse(/[{}]|[a-z]{3}/.test(l) || l.includes('天下'), `句子不完整：${l}`);
            }
            assert.isTrue(filled >= 12, `24 季只有 ${filled} 季有大事`);
        }
        const wide = await play(4);
        assert.isTrue(wide.map.shows > 0, '橫式要真的有播');
        for (let s = 0; s < 4; s++) assert.equals(0, peekSeasonWorldNews('clan-a', s).length);
    });

    it('演出中同一張地圖又掛一次：不搶先同步；演完再掛才同步', async () => {
        const { mod, map, session } = await play(8);
        const settled = map.changed();
        assert.isTrue(settled.length > 0, '測試資料要真的有城換主');
        map.forced = {};
        map.isSeasonShowRunning = true;
        mountLive(mod, session, map);
        assert.equals('', map.changed(), '演出中不該整份換色');
        const other = new FakeMap();
        mountLive(mod, session, other);
        assert.equals(settled, other.changed(), '換了新地圖就要同步');
        map.isSeasonShowRunning = false;
        mountLive(mod, session, map);
        assert.equals(settled, map.changed(), '演完後照常同步');
    });

    it('第 N 季重開：還沒換季就和一路玩下來相同，再過一季也相同', async () => {
        for (const n of [1, 8, 20, 40]) {
            const live = await play(n);
            const mod = boot();
            const map = new FakeMap();
            const session = new FakeSession('clan-a', n);
            mountLive(mod, session, map);
            await settle();
            assert.isTrue(n < 8 || live.map.changed().length > 0, '測試資料要真的有城換主');
            assert.equals(live.map.changed(), map.changed(), `第 ${n} 季重開`);
            assert.equals(0, map.shows, '還原不播演出');
            live.session.advance();
            session.advance();
            assert.equals(live.map.changed(), map.changed(), `第 ${n} 季重開後再過一季`);
        }
    });

    it('重進大廳換了新的地圖入口：歸屬還在，之後的演出開在新入口', async () => {
        const { mod, map, session } = await play(20);
        const next = new FakeMap();
        mountLive(mod, session, next);
        await settle();
        assert.equals(map.changed(), next.changed());
        const before = map.shows;
        for (let i = 0; i < 4; i++) session.advance();
        assert.equals(before, map.shows);
        assert.isTrue(next.shows > 0);
    });

    it('不播演出（直式）時歸屬照樣更新', async () => {
        const shown = await play(12);
        const quiet = await play(12, 'clan-a', () => false);
        assert.equals(0, quiet.map.shows);
        assert.equals(shown.map.changed(), quiet.map.changed());
    });

    it('播演出時不先劇透：開演當下地圖還是上一季的歸屬', async () => {
        const nineteen = await play(19);
        const twenty = await play(20);
        const keep = new FakeMap();
        keep.forced = twenty.map.atShowStart;
        assert.equals(nineteen.map.changed(), keep.changed());
    });

    it('換讀另一份存檔，或同一份退回較早的季：重新推算', async () => {
        const other = await play(20, 'clan-b');
        const early = await play(8);
        const { mod, session } = await play(20);
        const map = new FakeMap();
        session.clanUuid = 'clan-b';
        mountLive(mod, session, map);
        await settle();
        assert.equals(other.map.changed(), map.changed());
        session.clanUuid = 'clan-a';
        session.seasonsElapsed = 8;
        mountLive(mod, session, map);
        await settle();
        assert.equals(early.map.changed(), map.changed());
        // 直接讀到較晚的檔：不等下一次換季就要補到位
        const late = await play(20);
        session.seasonsElapsed = 20;
        mountLive(mod, session, map);
        await settle();
        assert.equals(late.map.changed(), map.changed());
    });

    it('季數對得上時重進大廳不重建世界', async () => {
        const { mod, session } = await play(5);
        const sink = session.sink;
        mountLive(mod, session, new FakeMap());
        await settle();
        assert.isTrue(session.sink === sink);
    });

    it('地圖入口失效丟例外：不影響後面幾季', async () => {
        const good = await play(20);
        const { mod, map, session } = await play(8);
        const broken = new FakeMap();
        const warn = console.warn;
        console.warn = () => undefined;
        try {
            broken.syncCityOwners = () => { throw new Error('節點已銷毀'); };
            broken.openSeasonShow = () => { broken.shows++; return {}; };
            mountLive(mod, session, broken);
            for (let i = 0; i < 12; i++) session.advance();
        } finally {
            console.warn = warn;
        }
        assert.isTrue(broken.shows > 0, '同步失敗時演出仍要開');
        mountLive(mod, session, map);
        await settle();
        assert.equals(good.map.changed(), map.changed());
    });

    it('正式設定（旗標關）：大地圖以存檔的州色為準，重開與直式都不蓋上推演結果', async () => {
        restoreOwners = undefined;
        const mod = boot();
        const map = new FakeMap();
        const session = new FakeSession('clan-a', 20);
        mountLive(mod, session, map, undefined, () => false);
        await settle();
        for (let i = 0; i < 4; i++) session.advance();
        assert.equals(0, Object.keys(map.forced).length);
    });

    it('先演和你有關的事：旗標開時每季帶入自家城、盟友、宿敵；旗標關時清掉', async () => {
        aboutYouFirst = true;
        await play(1);
        const ctx = getParadeAboutYou();
        assert.equals('shu', ctx?.allyIds.join(','));
        assert.equals('wei', ctx?.rivalIds.join(','));
        assert.isTrue((ctx?.playerCityIds?.length ?? 0) > 0, '要有自家州的城');
        aboutYouFirst = false;
        await play(1);
        assert.isTrue(getParadeAboutYou() === null);
    });

    it('近三季大事：還原開時重開列得出易主；旗標關時沒在地圖上演過的易主不列', async () => {
        const reopen = async (): Promise<FakeMap> => {
            const mod = boot();
            const map = new FakeMap();
            const session = new FakeSession('clan-a', 20);
            mountLive(mod, session, map, undefined, () => false);
            await settle();
            for (let i = 0; i < 3; i++) session.advance();
            return map;
        };
        const owned = (m: FakeMap): number => m.events.filter((e) => e.kind === 'captured' || e.kind === 'defection').length;
        const on = await reopen();
        assert.isTrue(owned(on) > 0, '測試資料要真的有易主');
        assert.isTrue(on.events.every((e) => e.season > 19), '只留近三季');
        restoreOwners = undefined;
        assert.equals(0, owned(await reopen()));
    });

    it('玩家根據地州的城：演出和資訊卡都不出現被攻下或倒戈，其他州照常', async () => {
        const geo = readJson('data/world-geo.v1') as { cities: { id: string; province: string }[] };
        let others = 0;
        for (const seat of ['yu', 'yan']) {
            const home = geo.cities.filter((c) => c.province === seat).map((c) => c.id);
            for (const uuid of ['clan-a', 'clan-b', 'clan-c', 'clan-d']) {
                const mod = boot();
                const map = new FakeMap();
                const session = new FakeSession(uuid);
                session.playerHallMapSeat = seat;
                mountLive(mod, session, map, undefined, () => true);
                await settle();
                for (let i = 0; i < 40; i++) {
                    session.advance();
                    const own = (map.events as readonly { kind: string; cityId?: string }[]).filter((e) => (e.kind === 'captured' || e.kind === 'defection') && home.includes(e.cityId ?? ''));
                    assert.equals(0, own.length, `${seat}/${uuid} 第 ${i} 季資訊卡`);
                }
                assert.equals('', map.taken.filter((c) => home.includes(c)).join(','), `${seat}/${uuid} 演出`);
                others += map.taken.length;
            }
        }
        assert.isTrue(others > 0, '其他州要照常易主');
    });

    return suite;
}
