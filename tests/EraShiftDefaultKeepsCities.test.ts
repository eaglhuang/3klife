/**
 * EraShiftDefaultKeepsCities — 公開版預設開關下，天下大亂重排時玩家占的城一律不動。
 *
 * 「預設開關」＝不設任何測試覆寫：城表 worldTableOn 用資料檔預設（world-city-start-owner.v1.json 為 true）；
 *   eraCities、eraChaos（資料檔 chaos.enabled）、rivalGrowth 都關；cityTribute 與網址旗標都不設。
 *   因此換季走舊分支：_playerCitiesBeforeEra → applyEraShift → _resetWorldTruth → _restorePlayerCities → _rivalizeExtraPlayerCities。
 *
 * 情境（玩家占城數）：1、3、30、57（接近九成）、0。
 *   玩家 1、3、30 座：其餘城全給諸侯 wu，諸侯領土佔比 ≥ 0.9，舊分支觸發重排。
 *   玩家 57 座：諸侯只剩 4 座，諸侯佔比 4/(4+1) = 0.8 < 0.9，舊分支不觸發重排（舊分支的玩家領土只計 _territories.length）。
 *       這一情境的斷言反過來：不得重排（resets＝0、不發事件），城一座不變。
 *   0 城：整張城表都是諸侯（wu 61 座，佔比 ≥ 0.9）；重排後玩家不得平白多城（尤其不得被送開局州城）。
 *
 * 每情境查：
 *   - 前提：預設城表確實開著；換季有走天下大亂評估、且確實重排過（_resetWorldTruth 有被呼叫；否則測試失敗，不空過）
 *   - 玩家原有城一座不少、不多；城主仍是玩家；守軍不變
 *   - 城建設、太守任命、縣令、主事、治理不變；換季評估段內民心與玩家城城主不變
 *   - 存檔 → 新 Session 讀檔一致（城集合、守軍、民心、其餘欄位）；讀檔後再換 4 季，玩家城數不減
 * 固定亂數 0.99（諸侯不擲到出征），排除一般攻城失城。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, GAME_SESSION_EVENTS, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { homeCityId, setWorldTableOnForTest, worldTableOn } from '../assets/scripts/core/world/CityStartOwners';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { CITY_ORDER } from '../assets/scripts/core/world/WorldCityOwnerCode';
import type { WorldCity } from '../assets/scripts/shared/lords/WorldTruth';
import { sys } from 'cc';

/** 第 4 季是年度評估季：前 3 季照常推進，第 4 次 advanceSeason 才會看天下大亂 */
const PRE_SEASONS = 3;
/** 讀檔後再換的季數 */
const POST_SEASONS = 4;
/** 整座城表的城數 */
const ALL_CITIES = 61;
/** 諸侯（非玩家）的城主代碼：城表上其餘城全歸他 */
const RIVAL = 'wu';
/** 玩家城守軍、諸侯城守軍：守軍值可比對 */
const MINE_GARRISON = 9;
const RIVAL_GARRISON = 7;

type Inner = {
    _worldSave: { worldCities?: Record<string, WorldCity>; worldWars?: unknown[] };
    _cityDev: Record<string, unknown>;
    _officerAppointments: Record<string, Record<string, string>>;
    _magistrateUid: string | null;
    _governance: unknown[];
    _resetWorldTruth: () => void;
    _emit: (name: string, payload: unknown) => void;
    _tickEraShift: (w: RivalWorld) => void;
    playerHallMapSeat: string;
};

interface Scenario {
    readonly label: string;
    /** 玩家占的城數（0＝整張城表都是諸侯） */
    readonly playerCount: number;
    /** 這一情境換季應不應該重排（諸侯佔比達門檻才重排） */
    readonly reshuffles: boolean;
}

const SCENARIOS: readonly Scenario[] = [
    { label: '玩家 1 城', playerCount: 1, reshuffles: true },
    { label: '玩家 3 城', playerCount: 3, reshuffles: true },
    { label: '玩家 30 城', playerCount: 30, reshuffles: true },
    { label: '玩家 57 城（諸侯只剩 4 座，不會觸發重排，城一座不變）', playerCount: 57, reshuffles: false },
    { label: '玩家 0 城', playerCount: 0, reshuffles: true },
];

/**
 * 城表：玩家占 playerCount 座（主城必在內，其餘從表尾取），其餘全給諸侯 RIVAL。
 * 0 座時全部諸侯，不放主城。
 */
function seededCities(seat: string, playerCount: number): Record<string, WorldCity> {
    const ids = [...CITY_ORDER];
    const mine = new Set<string>();
    if (playerCount > 0) mine.add(homeCityId(seat));
    for (let i = ids.length - 1; i >= 0 && mine.size < playerCount; i--) mine.add(ids[i]);
    const out: Record<string, WorldCity> = {};
    for (const id of ids) out[id] = mine.has(id) ? { ownerId: 'player', garrison: MINE_GARRISON } : { ownerId: RIVAL, garrison: RIVAL_GARRISON };
    return out;
}

function playerOwned(cities: Readonly<Record<string, WorldCity>>): string[] {
    return Object.keys(cities).filter((id) => cities[id].ownerId === 'player').sort();
}

/** 名冊真實武將：zhao 主事，cao 太守、縣令 */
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
    s.setRandomSource(() => 0.99);
    return s;
}

/** 目前的城表（預設城表開著，讀 worldCities）：id → {ownerId, garrison} */
function citiesOf(s: GameSession): Record<string, WorldCity> {
    const inner = s as unknown as Inner;
    return { ...(inner._worldSave.worldCities ?? {}) };
}

/** 物件鍵依字母序，比對的是值不是寫入順序 */
function stable(v: unknown): string {
    return JSON.stringify(v, (_k, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x)
        ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}

/** 玩家城以外、但重排不准動的欄位：城建設、任命、縣令、主事、治理 */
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

function dominantRivals(): RivalWorld {
    const world = createRivalWorld();
    return { nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, territories: 400 } : n)) };
}

/** 換季評估段（_tickEraShift）的觀察：重排次數、事件、民心與玩家城城主是否照舊 */
type Watch = { resets: number; reshuffled: number; tickCalls: number; moraleSame: boolean; mineSame: boolean };
function watch(s: GameSession, mine: () => string[]): Watch {
    const inner = s as unknown as Inner;
    const c: Watch = { resets: 0, reshuffled: 0, tickCalls: 0, moraleSame: true, mineSame: true };
    const resetOrig = inner._resetWorldTruth.bind(s);
    inner._resetWorldTruth = () => { c.resets++; resetOrig(); };
    const emitOrig = inner._emit.bind(s);
    inner._emit = (name: string, payload: unknown) => {
        if (name === GAME_SESSION_EVENTS.EraReshuffled) c.reshuffled++;
        emitOrig(name, payload);
    };
    const tickOrig = inner._tickEraShift.bind(s);
    inner._tickEraShift = (w: RivalWorld) => {
        c.tickCalls++;
        const m0 = s.cityMorale;
        const owners0 = stable(mine().map((id) => [id, citiesOf(s)[id]?.ownerId]));
        tickOrig(w);
        if (s.cityMorale !== m0) c.moraleSame = false;
        if (stable(mine().map((id) => [id, citiesOf(s)[id]?.ownerId])) !== owners0) c.mineSame = false;
    };
    return c;
}

/** 玩家城（依 mine 列表）的 id → 守軍 */
function garrisonOfMine(cities: Readonly<Record<string, WorldCity>>, mine: readonly string[]): string {
    return stable(mine.map((id) => [id, cities[id]?.garrison]));
}

async function runCase(sc: Scenario) {
    services().initialize();
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');
    // 預設開關：不覆寫城表（資料檔預設開）、不設 V66 覆寫、不設網址旗標（eraCities／eraChaos／rivalGrowth／cityTribute 皆為預設）
    setWorldTableOnForTest(null);
    setPreviewUrlSwitches(false);
    (globalThis as { location?: { search: string } }).location = { search: '' };
    try {
        const adapter = new MemoryStorageAdapter();
        const s = build(adapter);
        s.startNewGame(31);
        await s.setRivals(createRivalWorld());
        for (let i = 0; i < PRE_SEASONS; i++) await s.advanceSeason();
        const inner = s as unknown as Inner;
        const seat = inner.playerHallMapSeat;
        // 佈置：玩家城、城建設、任命、縣令、主事、治理、民心
        inner._worldSave = { ...inner._worldSave, worldWars: [], worldCities: seededCities(seat, sc.playerCount) };
        inner._cityDev = sc.playerCount > 0 ? { [homeCityId(seat)]: { scale: 'middle', exp: 7, largeType: null } } : {};
        inner._officerAppointments = sc.playerCount > 0 ? { [homeCityId(seat)]: { taishou: 'cao' } } : {};
        inner._magistrateUid = 'cao';
        inner._governance = [{ generalUid: 'zhao', task: 'commerce' }];
        s.adjustCityMorale(-9);
        await s.setRivals(dominantRivals());
        const beforeCities = citiesOf(s);
        const beforeMine = playerOwned(beforeCities);
        const beforeGarrison = garrisonOfMine(beforeCities, beforeMine);
        const beforeFields = playerFields(s);
        const w1 = watch(s, () => beforeMine);

        await s.advanceSeason();

        const afterCities = citiesOf(s);
        const afterMine = playerOwned(afterCities);
        const afterGarrison = garrisonOfMine(afterCities, beforeMine);
        const afterFields = playerFields(s);

        // 存檔 → 新 Session 讀檔（讀檔端不呼叫 setRivals）
        const morale0 = s.cityMorale;
        await s.save();
        const b = build(adapter);
        assert.isTrue(await b.load(), `${sc.label} 讀檔成功`);
        const loadedCities = citiesOf(b);
        const loadedMine = playerOwned(loadedCities);
        const loadedGarrison = garrisonOfMine(loadedCities, beforeMine);
        const loadedFields = playerFields(b);
        const loadedMorale = b.cityMorale;

        // 讀檔後再換 4 季（不呼叫 setRivals）：玩家城數不得減少
        const counts: number[] = [];
        for (let i = 0; i < POST_SEASONS; i++) {
            await b.advanceSeason();
            counts.push(playerOwned(citiesOf(b)).length);
        }
        return {
            sc, tableOn: worldTableOn(), beforeMine, afterMine, loadedMine,
            beforeGarrison, afterGarrison, loadedGarrison,
            beforeFields, afterFields, loadedFields, morale0, loadedMorale, watch: w1, counts,
        };
    } finally {
        setWorldTableOnForTest(null);
        setPreviewUrlSwitches(false);
    }
}

type Result = Awaited<ReturnType<typeof runCase>>;

function assertKept(r: Result): void {
    const tag = r.sc.label;
    const n = r.sc.playerCount;
    // 前提：預設城表確實開著（情境是預設開關，不是測試覆寫）
    assert.isTrue(r.tableOn, `${tag} 前提：預設城表開著`);
    // 前提：佈置的玩家城數正確
    assert.equals(n, r.beforeMine.length, `${tag} 佈置的玩家城數`);
    // 前提：換季真的評估過
    assert.isTrue(r.watch.tickCalls > 0, `${tag} 換季有走天下大亂評估`);
    if (r.sc.reshuffles) {
        // 前提：這一情境真的重排過（否則不算通過）
        assert.isTrue(r.watch.resets > 0, `${tag} 有觸發重排（_resetWorldTruth）`);
        assert.equals(1, r.watch.reshuffled, `${tag} 重排事件恰一次`);
    } else {
        // 諸侯佔比未達門檻：不得重排、不發事件
        assert.equals(0, r.watch.resets, `${tag} 未達門檻不重排（resets）`);
        assert.equals(0, r.watch.reshuffled, `${tag} 未達門檻不發重排事件`);
    }
    // 規則：玩家城集合重排前後、讀檔後完全相等（不少、不多、城主不換）
    assert.equals(r.beforeMine.join(','), r.afterMine.join(','), `${tag} 重排後玩家城集合不變`);
    assert.equals(r.beforeMine.join(','), r.loadedMine.join(','), `${tag} 讀檔後玩家城集合不變`);
    assert.equals(n, r.afterMine.length, `${tag} 重排後玩家城數不多不少`);
    assert.equals(n, r.loadedMine.length, `${tag} 讀檔後玩家城數不多不少`);
    // 0 城：重排後、讀檔後玩家都是 0 座（不得被送開局州城）
    if (n === 0) {
        assert.equals(0, r.afterMine.length, `${tag} 0 城重排後玩家不得平白多城`);
        assert.equals(0, r.loadedMine.length, `${tag} 0 城讀檔後玩家不得平白多城`);
    }
    // 規則：玩家城守軍不變（重排後、讀檔後）
    assert.equals(r.beforeGarrison, r.afterGarrison, `${tag} 玩家城守軍重排後不變`);
    assert.equals(r.beforeGarrison, r.loadedGarrison, `${tag} 玩家城守軍讀檔後不變`);
    // 規則：換季評估段內民心、玩家城城主不變
    assert.isTrue(r.watch.moraleSame, `${tag} 換季評估段內民心不變`);
    assert.isTrue(r.watch.mineSame, `${tag} 換季評估段內玩家城城主不變`);
    // 規則：城建設、任命、縣令、主事、治理不變
    assertFieldsEqual(r.beforeFields, r.afterFields, `${tag} 重排後`);
    // 讀檔後：城建設（cityDev）與任命（officerAppointments）是 cityTribute 的功能，這裡 cityTribute 關著，不寫進存檔、讀檔端不還原，不比；其餘欄位比
    const { cityDev: _skipCityDev, officerAppointments: _skipAppt, ...loadedRest } = r.beforeFields;
    void _skipCityDev;
    void _skipAppt;
    assertFieldsEqual(loadedRest, r.loadedFields, `${tag} 讀檔後`);
    // 規則：民心存讀檔一致
    assert.equals(r.morale0, r.loadedMorale, `${tag} 讀檔後民心與存檔前一致`);
    // 規則：讀檔後再換 4 季，玩家城數不減
    for (const c of r.counts) assert.isTrue(c >= n, `${tag} 讀檔後再換季玩家城不減 counts=${r.counts.join(',')}`);
}

export function createEraShiftDefaultKeepsCitiesSuite(): TestSuite {
    const suite = new TestSuite('EraShiftDefaultKeepsCities (公開版預設開關下天下大亂重排留住玩家城)');

    suite.test(`城表共 ${ALL_CITIES} 座（情境前提）`, () => {
        assert.equals(ALL_CITIES, CITY_ORDER.length, 'CITY_ORDER 長度');
    });

    for (const sc of SCENARIOS) {
        suite.test(`${sc.label}：${sc.reshuffles ? '重排確實發生，' : '不觸發重排，'}玩家城不少不多、守軍與城主不變；城建設、任命、縣令、主事、治理、民心不變；存讀檔一致；再換 4 季不少城`, async () => {
            const r = await runCase(sc);
            assertKept(r);
        });
    }

    return suite;
}
