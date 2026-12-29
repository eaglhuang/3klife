/**
 * EraShiftKeepPlayerCities — 天下大亂重排時，玩家占的城一律不動（DC-90／DC-91）。
 *
 * 三種玩家城數：
 *   61 城（玩家統一天下）：任何重排路徑都不重排（不清城表、不清戰事、不換諸侯、不發 EraReshuffled）；
 *       換季後結局待看狀態出現一次（pendingUnification），看過後存讀檔、再換 4 季都不再出現。
 *   3 城、1 城：諸侯占九成（城表上其餘 58／60 城都是 'wu'），走 B 路徑真的重排（resets > 0、EraReshuffled 恰一次）；
 *       玩家城的城主、守軍、城建設、任命、縣令、主事、民心都不動。
 * 每條路徑：開局推 3 季、佈置玩家城與各項資料，推第 4 季（年度評估）觸發換季，存檔後新 Session（不呼叫 setRivals）讀檔比對，
 *   再於讀檔後的 Session 換 4 季，玩家城數不得減少。
 * 「一般攻城失城」排除法：整個測試固定亂數（setRandomSource 0.99，諸侯不擲到出征）；
 *   若仍有失城，視為測試失敗而不是放寬斷言。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { homeCityId, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setEraChaos } from '../assets/scripts/core/systems/EraShiftByCities';
import { CITY_ORDER, startCityOwners } from '../assets/scripts/core/world/WorldCityOwnerCode';
import type { WorldCity } from '../assets/scripts/shared/lords/WorldTruth';
import { sys } from 'cc';

const SEAT = 'sili';
/** 第 4 季是年度評估季：前 3 季照常推進，第 4 次 advanceSeason 才會看天下大亂 */
const PRE_SEASONS = 3;
/** 讀檔後再換的季數 */
const POST_SEASONS = 4;
/** 整座城表的城數（統一＝全部城都是玩家） */
const ALL_CITIES = 61;
/** 諸侯（非玩家）的城主代碼：城表上其餘城全歸他 → 占九成以上 */
const RIVAL = 'wu';

type Inner = {
    _worldSave: { worldCities?: Record<string, WorldCity>; worldWars?: unknown[] };
    _cityOwnerCode: Record<string, string> | null;
    _cityDev: Record<string, unknown>;
    _officerAppointments: Record<string, Record<string, string>>;
    _magistrateUid: string | null;
    _governance: unknown[];
    _resetWorldTruth: () => void;
    _emit: (name: string, payload: unknown) => void;
    playerHallMapSeat: string;
};

interface Scenario {
    readonly label: string;
    /** 玩家占的城數：61＝統一；3、1＝諸侯占九成，應該重排 */
    readonly playerCount: number;
    /** 城表（worldTableOn）開著 */
    readonly tableOn: boolean;
    /** eraCities 開關（開著走 B 路徑：城表算占城比例） */
    readonly eraCities: boolean;
    /** 天下大亂新開關（eraChaos）；開著走 B 路徑，門檻 0.6 */
    readonly chaos: boolean;
    /** rivalGrowth 旗標（?rivalGrowth=1）；開著走 B 路徑 */
    readonly rivalGrowth: boolean;
}

/**
 * 城表：玩家占 playerCount 座（主城必在內，其餘從表尾取），其餘全給諸侯 RIVAL。
 * 玩家城守軍 9、諸侯城守軍 7，守軍值可比對。
 */
function seededCities(seat: string, playerCount: number): Record<string, WorldCity> {
    const ids = [...CITY_ORDER];
    const mine = new Set<string>([homeCityId(seat)]);
    for (let i = ids.length - 1; i >= 0 && mine.size < playerCount; i--) mine.add(ids[i]);
    const out: Record<string, WorldCity> = {};
    for (const id of ids) out[id] = mine.has(id) ? { ownerId: 'player', garrison: 9 } : { ownerId: RIVAL, garrison: 7 };
    return out;
}

function playerOwned(cities: Readonly<Record<string, WorldCity>>): string[] {
    return Object.keys(cities).filter((id) => cities[id].ownerId === 'player').sort();
}

/** 名冊真實武將（id 用於太守、縣令、主事、任命）：zhao 主事，cao 太守、縣令 */
function gen(id: string, age: number): GeneralConfig {
    return {
        id, name: id, faction: 'player', gender: '男', age, hp: 900, str: 80, int: 60, lea: 70, pol: 50, cha: 50, luk: 40, ep: 70,
        maxLifespan: 90, vitality: 100, maxVitality: 100, fatherId: 'father', templateId: `${id}-1`,
    } as unknown as GeneralConfig;
}

function build(adapter: MemoryStorageAdapter): GameSession {
    const s = new GameSession(17);
    s.setRosterStore(new InMemoryRosterStore([gen('zhao', 28), gen('cao', 30)]));
    s.setLifecycle(new LegacyService(new MemoryStorageAdapter()));
    s.setSaveService(new PlayerSaveService(adapter));
    s.setAutoSave(false);
    // 固定亂數：諸侯不擲到出征，也不會因隨機攻城失城（一般攻城失城不在本測試範圍）
    s.setRandomSource(() => 0.99);
    return s;
}

/** 大地圖開關開著：城表；關著：字串城主（_cityOwnerCode）。兩種都回 id → {ownerId, garrison} */
function citiesOf(s: GameSession): Record<string, WorldCity> {
    const inner = s as unknown as Inner;
    if (inner._worldSave.worldCities && Object.keys(inner._worldSave.worldCities).length > 0) return inner._worldSave.worldCities;
    const owners = inner._cityOwnerCode ?? startCityOwners(inner.playerHallMapSeat);
    return Object.fromEntries(Object.entries(owners).map(([id, ownerId]) => [id, { ownerId, garrison: 0 }]));
}

/** 物件鍵依字母序，比對的是值不是寫入順序 */
function stable(v: unknown): string {
    return JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}

/** 玩家城以外、但重排不准動的欄位：城建設、任命、縣令、主事、治理（民心見 tickAround） */
function playerFields(s: GameSession): Record<string, string> {
    const inner = s as unknown as Inner;
    return {
        cityDev: stable(inner._cityDev),
        officerAppointments: stable(inner._officerAppointments),
        magistrateUid: stable(inner._magistrateUid),
        governance: stable(inner._governance),
    };
}

function assertFieldsEqual(want: Record<string, string>, got: Record<string, string>, tag: string): void {
    for (const key of Object.keys(want)) assert.equals(want[key], got[key], `${tag} ${key} 前=${want[key]} 後=${got[key]}`);
}

function dominantWei(): RivalWorld {
    const world = createRivalWorld();
    return { nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, territories: 400 } : n)) };
}

/** 計數換季重排：_resetWorldTruth（重排清天下）與 EraReshuffled 事件各幾次 */
function watch(s: GameSession): { resets: number; reshuffled: number } {
    const inner = s as unknown as Inner;
    const c = { resets: 0, reshuffled: 0 };
    const resetOrig = inner._resetWorldTruth.bind(s);
    inner._resetWorldTruth = () => { c.resets++; resetOrig(); };
    const emitOrig = inner._emit.bind(s);
    inner._emit = (name: string, payload: unknown) => {
        if (name === GAME_SESSION_EVENTS.EraReshuffled) c.reshuffled++;
        emitOrig(name, payload);
    };
    return c;
}

/** 換季評估那一段（_tickEraShift）前後：民心與玩家城守軍是否照舊。民心每季會自然漲跌，只比重排那一段 */
type TickAround = { moraleSame: boolean; garrisonSame: boolean; calls: number };
function watchTick(s: GameSession, mine: () => string[]): TickAround {
    const inner = s as unknown as Inner & { _tickEraShift: (w: RivalWorld) => void };
    const out: TickAround = { moraleSame: true, garrisonSame: true, calls: 0 };
    const garrisonOf = (): string => { const c = citiesOf(s); return stable(mine().map((id) => [id, c[id]?.garrison])); };
    const orig = inner._tickEraShift.bind(s);
    inner._tickEraShift = (w: RivalWorld) => {
        out.calls++;
        const m0 = s.cityMorale;
        const g0 = garrisonOf();
        orig(w);
        if (s.cityMorale !== m0) out.moraleSame = false;
        if (garrisonOf() !== g0) out.garrisonSame = false;
    };
    return out;
}

function ownerMap(cities: Readonly<Record<string, WorldCity>>): string {
    return stable(Object.fromEntries(Object.entries(cities).map(([id, c]) => [id, c.ownerId])));
}

function isUnifiedScenario(sc: Scenario): boolean {
    return sc.playerCount >= ALL_CITIES;
}

async function runCase(sc: Scenario) {
    services().initialize();
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');
    setWorldTableOnForTest(sc.tableOn);
    setV66Switch('eraCities', sc.eraCities);
    setEraChaos(sc.chaos);
    setPreviewUrlSwitches(true);
    // cityTribute 開：城建設與任命才會寫進存檔（旗標關時 cityDev 不寫欄位）
    (globalThis as { location?: { search: string } }).location = { search: `?cityTribute=1${sc.rivalGrowth ? '&rivalGrowth=1' : ''}` };
    try {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter);
        s.startNewGame(31);
        await s.setRivals(createRivalWorld());
        for (let i = 0; i < PRE_SEASONS; i++) await s.advanceSeason();
        const inner = s as unknown as Inner;
        // 佈置：玩家城（含開局城）、城建設、任命、縣令、主事、民心
        const table = seededCities(inner.playerHallMapSeat, sc.playerCount);
        // 清掉開局前留下的進行中戰事（一般攻城失城不在本測試範圍，見檔頭）
        inner._worldSave = { ...inner._worldSave, worldWars: [] };
        if (sc.tableOn) inner._worldSave = { ...inner._worldSave, worldCities: table };
        else inner._cityOwnerCode = Object.fromEntries(Object.entries(table).map(([id, c]) => [id, c.ownerId]));
        inner._cityDev = { [homeCityId(inner.playerHallMapSeat)]: { scale: 'middle', exp: 7, largeType: null } };
        // 任命掛在主城（城表關著時，存檔只認得本州的主城任命）
        inner._officerAppointments = { [homeCityId(inner.playerHallMapSeat)]: { taishou: 'cao' } };
        inner._magistrateUid = 'cao';
        inner._governance = [{ generalUid: 'zhao', task: 'commerce' }];
        s.adjustCityMorale(-9);
        await s.setRivals(dominantWei());
        const before = citiesOf(s);
        const beforeMine = playerOwned(before);
        const beforeFields = playerFields(s);
        const c1 = watch(s);
        const tick = watchTick(s, () => beforeMine);

        await s.advanceSeason();

        const after = citiesOf(s);
        const afterMine = playerOwned(after);
        const afterFields = playerFields(s);
        const afterWatch = { resets: c1.resets, reshuffled: c1.reshuffled };

        // 存檔 → 新 Session 讀檔（讀檔端不呼叫 setRivals）
        const pendingAtSeason = s.pendingUnification();
        if (isUnifiedScenario(sc) && sc.tableOn) {
            assert.isTrue(pendingAtSeason !== null, `${sc.label} 統一後換季應出現結局待看`);
            await s.markUnificationSeen();
        }
        const morale0 = s.cityMorale;
        await s.save();
        const b = build(adapter);
        assert.isTrue(await b.load(), `${sc.label} 讀檔成功`);
        const loadedMorale = b.cityMorale;
        const loaded = citiesOf(b);
        const loadedFields = playerFields(b);
        const loadedPending = b.pendingUnification();

        // 讀檔後再換 4 季（不呼叫 setRivals）：玩家城數不得減少
        const c2 = watch(b);
        const counts: number[] = [];
        let pendingAfterLoad = 0;
        for (let i = 0; i < POST_SEASONS; i++) {
            await b.advanceSeason();
            counts.push(playerOwned(citiesOf(b)).length);
            if (b.pendingUnification() !== null) pendingAfterLoad++;
        }
        return {
            sc, before, after, loaded, beforeMine, afterMine, loadedMine: playerOwned(loaded), beforeFields, afterFields, loadedFields,
            afterWatch, tick, postWatch: c2, morale0, loadedMorale, pendingAtSeason, loadedPending, counts, pendingAfterLoad,
        };
    } finally {
        setWorldTableOnForTest(null);
        setV66Switch('eraCities', null);
        setEraChaos(null);
        setPreviewUrlSwitches(false);
    }
}

function assertKept(r: Awaited<ReturnType<typeof runCase>>): void {
    const tag = r.sc.label;
    const n = r.sc.playerCount;
    // 玩家城數符合情境（61＝統一；3、1＝諸侯占九成）
    assert.equals(n, r.beforeMine.length, `${tag} 佈置的玩家城數`);
    if (isUnifiedScenario(r.sc)) {
        // 統一：任何重排路徑都不重排
        assert.equals(0, r.afterWatch.resets, `${tag} 統一不清天下（resets）`);
        assert.equals(0, r.afterWatch.reshuffled, `${tag} 統一不發重排事件`);
        assert.equals(ALL_CITIES, r.afterMine.length, `${tag} 統一後仍是 61 城`);
        assert.equals(ownerMap(r.before), ownerMap(r.after), `${tag} 統一後城主表不變`);
        assert.equals(ownerMap(r.before), ownerMap(r.loaded), `${tag} 統一讀檔後城主表不變`);
        if (r.sc.tableOn) {
            assert.isTrue(r.pendingAtSeason !== null, `${tag} 統一結局待看出現`);
            assert.isTrue(r.loadedPending === null, `${tag} 看過結局存檔後讀檔不再出現`);
            assert.equals(0, r.pendingAfterLoad, `${tag} 讀檔後再換季結局不重複出現`);
        }
    } else {
        // 諸侯占九成：重排要真的發生，而且恰一次
        assert.isTrue(r.afterWatch.resets > 0, `${tag} 有觸發重排`);
        assert.equals(1, r.afterWatch.reshuffled, `${tag} 重排事件恰一次`);
    }
    // 玩家的城一座都不能丟、城主不能換（重排前玩家的城＝重排後玩家的城）
    assert.equals(r.beforeMine.join(','), r.afterMine.join(','), `${tag} 重排後玩家城不變`);
    assert.equals(r.beforeMine.join(','), r.loadedMine.join(','), `${tag} 讀檔後玩家城不變`);
    for (const id of r.beforeMine) {
        assert.equals(r.before[id].garrison, r.after[id].garrison, `${tag} ${id} 守軍（重排後）`);
        assert.equals(r.before[id].garrison, r.loaded[id].garrison, `${tag} ${id} 守軍（讀檔後）`);
    }
    assert.isTrue(r.tick.calls > 0, `${tag} 換季有走天下大亂評估`);
    assert.isTrue(r.tick.moraleSame, `${tag} 換季評估段內民心不變`);
    assert.isTrue(r.tick.garrisonSame, `${tag} 換季評估段內玩家城守軍不變`);
    assertFieldsEqual(r.beforeFields, r.afterFields, `${tag} 重排後不變`);
    assertFieldsEqual(r.beforeFields, r.loadedFields, `${tag} 讀檔後不變`);
    assert.equals(r.morale0, r.loadedMorale, `${tag} 讀檔後民心與存檔前一致`);
    // 讀檔後再換 4 季：玩家城數不得因重排而少（攻城失城已由固定亂數排除）
    for (const c of r.counts) assert.isTrue(c >= n, `${tag} 讀檔後再換季玩家城不減 counts=${r.counts.join(',')}`);
    if (isUnifiedScenario(r.sc)) {
        assert.equals(0, r.postWatch.resets, `${tag} 讀檔後統一不清天下`);
        assert.equals(0, r.postWatch.reshuffled, `${tag} 讀檔後統一不發重排事件`);
    }
}

const SCENARIOS: readonly Scenario[] = [
    // 61 城：統一，各路徑都不重排
    { label: '61 城 A 舊規則 eraCities 關 城表開', playerCount: 61, tableOn: true, eraCities: false, chaos: false, rivalGrowth: false },
    { label: '61 城 B eraCities 開 城表開', playerCount: 61, tableOn: true, eraCities: true, chaos: false, rivalGrowth: false },
    { label: '61 城 B eraChaos 開 城表開', playerCount: 61, tableOn: true, eraCities: false, chaos: true, rivalGrowth: false },
    { label: '61 城 B rivalGrowth 開 城表開', playerCount: 61, tableOn: true, eraCities: false, chaos: false, rivalGrowth: true },
    { label: '61 城 B eraCities 開 城表關（E）', playerCount: 61, tableOn: false, eraCities: true, chaos: false, rivalGrowth: false },
    // 3 城、1 城：諸侯占九成，真的重排，玩家城不動
    { label: '3 城 B eraCities 開 城表開', playerCount: 3, tableOn: true, eraCities: true, chaos: false, rivalGrowth: false },
    { label: '3 城 B eraChaos 開 城表開', playerCount: 3, tableOn: true, eraCities: false, chaos: true, rivalGrowth: false },
    { label: '3 城 B eraCities 開 城表關（E）', playerCount: 3, tableOn: false, eraCities: true, chaos: false, rivalGrowth: false },
    { label: '1 城 B eraCities 開 城表開', playerCount: 1, tableOn: true, eraCities: true, chaos: false, rivalGrowth: false },
    { label: '1 城 B eraChaos 開 城表開', playerCount: 1, tableOn: true, eraCities: false, chaos: true, rivalGrowth: false },
    { label: '1 城 B eraCities 開 城表關（E）', playerCount: 1, tableOn: false, eraCities: true, chaos: false, rivalGrowth: false },
];

export function createEraShiftKeepPlayerCitiesSuite(): TestSuite {
    const suite = new TestSuite('EraShiftKeepPlayerCities (天下大亂重排留住玩家城 DC-90／DC-91)');

    suite.test('城表共 61 座（情境前提）', () => {
        assert.equals(ALL_CITIES, CITY_ORDER.length, 'CITY_ORDER 長度');
    });

    for (const sc of SCENARIOS) {
        suite.test(`${sc.label}：玩家城城主與守軍不動，城建設／任命／縣令／主事／民心不變，存讀檔一致，再換 4 季不少城`, async () => {
            const r = await runCase(sc);
            assertKept(r);
        });
    }

    return suite;
}
