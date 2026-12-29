/**
 * EraShiftRefillNeverTakesPlayerCity — 天下大亂重排後補發開局州城的規則（DC-90／DC-91 補充）。
 *
 * 規則：補發開局州城時，補發名單（backfillWorldCities）可以把開局州城改給最大諸侯，
 *       但不可以拿玩家的城去補。
 * 情境：玩家占著 sili 的開局州城 luoyang（主城）、hulao、henei，再加一座非開局城；其餘全歸諸侯。
 *       補發名單含 hulao、henei（開局州城，城主本來就是玩家），重排後這兩座仍是玩家的、守軍不變；
 *       玩家的其他城也沒有被拿去頂替：重排前後玩家城集合完全相等，守軍照舊。
 * 三條路徑：舊規則（eraCities／eraChaos／rivalGrowth 都關，城表開）、城表規則（eraCities 開，城表開）、
 *       大地圖關（eraCities 開，城表關，字串城主）。
 * 固定亂數 0.99（諸侯不擲到出征），排除一般攻城失城。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { homeCityId, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { backfillWorldCities } from '../assets/scripts/core/world/WorldLordSeason';
import { setV66Switch } from '../assets/scripts/core/systems/V66Switches';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setEraChaos } from '../assets/scripts/core/systems/EraShiftByCities';
import { CITY_ORDER, startCityOwners } from '../assets/scripts/core/world/WorldCityOwnerCode';
import type { WorldCity } from '../assets/scripts/shared/lords/WorldTruth';
import { sys } from 'cc';

const SEAT = 'sili';
/** sili 的開局州城（城主本來就是玩家）：主城 luoyang、其餘 hulao、henei */
const START_CITIES = ['luoyang', 'hulao', 'henei'] as const;
/** 諸侯（非玩家）的城主代碼 */
const RIVAL = 'wu';
const PRE_SEASONS = 3;

type Inner = {
    _worldSave: { worldCities?: Record<string, WorldCity>; worldWars?: unknown[] };
    _cityOwnerCode: Record<string, string> | null;
    _resetWorldTruth: () => void;
    playerHallMapSeat: string;
};

interface Scenario {
    readonly label: string;
    readonly tableOn: boolean;
    readonly eraCities: boolean;
    readonly chaos: boolean;
    readonly rivalGrowth: boolean;
}

const SCENARIOS: readonly Scenario[] = [
    { label: '舊規則 eraCities 關 eraChaos 關 rivalGrowth 關 城表開', tableOn: true, eraCities: false, chaos: false, rivalGrowth: false },
    { label: '城表規則 eraCities 開 城表開', tableOn: true, eraCities: true, chaos: false, rivalGrowth: false },
    { label: '大地圖關 eraCities 開 城表關（字串城主）', tableOn: false, eraCities: true, chaos: false, rivalGrowth: false },
];

/** 玩家占的城：開局州城三座（含主城）＋城表末尾一座非開局城；其餘全給諸侯 RIVAL。玩家城守軍 9、諸侯城守軍 7 */
function seededCities(seat: string): Record<string, WorldCity> {
    const ids = [...CITY_ORDER];
    const mine = new Set<string>([homeCityId(seat), ...START_CITIES]);
    mine.add(ids[ids.length - 1]);
    const out: Record<string, WorldCity> = {};
    for (const id of ids) out[id] = mine.has(id) ? { ownerId: 'player', garrison: 9 } : { ownerId: RIVAL, garrison: 7 };
    return out;
}

function playerOwned(cities: Readonly<Record<string, WorldCity>>): string[] {
    return Object.keys(cities).filter((id) => cities[id].ownerId === 'player').sort();
}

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

/** 城表開著看城表；關著看字串城主（_cityOwnerCode）。兩種都回 id → {ownerId, garrison} */
function citiesOf(s: GameSession): Record<string, WorldCity> {
    const inner = s as unknown as Inner;
    if (inner._worldSave.worldCities && Object.keys(inner._worldSave.worldCities).length > 0) return inner._worldSave.worldCities;
    const owners = inner._cityOwnerCode ?? startCityOwners(inner.playerHallMapSeat);
    return Object.fromEntries(Object.entries(owners).map(([id, ownerId]) => [id, { ownerId, garrison: 0 }]));
}

/** 重排（_resetWorldTruth）次數 */
function countResets(s: GameSession): { resets: number } {
    const inner = s as unknown as Inner;
    const c = { resets: 0 };
    const orig = inner._resetWorldTruth.bind(s);
    inner._resetWorldTruth = () => { c.resets++; orig(); };
    return c;
}

async function runCase(sc: Scenario) {
    services().initialize();
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');
    setWorldTableOnForTest(sc.tableOn);
    setV66Switch('eraCities', sc.eraCities);
    setEraChaos(sc.chaos);
    setPreviewUrlSwitches(true);
    (globalThis as { location?: { search: string } }).location = { search: `?cityTribute=1${sc.rivalGrowth ? '&rivalGrowth=1' : ''}` };
    try {
        const s = build(new MemoryStorageAdapter());
        s.startNewGame(31);
        await s.setRivals(createRivalWorld());
        for (let i = 0; i < PRE_SEASONS; i++) await s.advanceSeason();
        const inner = s as unknown as Inner;
        const table = seededCities(inner.playerHallMapSeat);
        inner._worldSave = { ...inner._worldSave, worldWars: [] };
        if (sc.tableOn) inner._worldSave = { ...inner._worldSave, worldCities: table };
        else inner._cityOwnerCode = Object.fromEntries(Object.entries(table).map(([id, c]) => [id, c.ownerId]));
        // 壓低諸侯以外的變數：rival 城表一律 wu，九成以上占城 → 天下大亂門檻達標
        const dominant: RivalWorld = { nations: createRivalWorld().nations.map((n) => (n.id === 'wei' ? { ...n, territories: 400 } : n)) };
        await s.setRivals(dominant);
        // 補發名單（開局州城）：重排前的補發名單，用來確認 hulao、henei 真的在名單上、城主是玩家
        const refill = backfillWorldCities(SEAT, dominant.nations);
        const before = citiesOf(s);
        const beforeMine = playerOwned(before);
        const resets = countResets(s);

        await s.advanceSeason();

        const after = citiesOf(s);
        return { refill, before, after, beforeMine, afterMine: playerOwned(after), resets: resets.resets };
    } finally {
        setWorldTableOnForTest(null);
        setV66Switch('eraCities', null);
        setEraChaos(null);
        setPreviewUrlSwitches(false);
    }
}

function assertRefillKept(sc: Scenario, r: Awaited<ReturnType<typeof runCase>>): void {
    const tag = sc.label;
    // 前提：補發名單含玩家占著的開局州城（城主是玩家）
    for (const id of START_CITIES) assert.equals('player', r.refill[id]?.ownerId, `${tag} 補發名單 ${id} 城主是玩家`);
    // 前提：換季真的重排（有清天下）
    assert.isTrue(r.resets > 0, `${tag} 有觸發重排`);
    // 規則：玩家的城集合重排前後完全相等（補發沒有拿玩家的城去補，也沒有少）
    assert.equals(r.beforeMine.join(','), r.afterMine.join(','), `${tag} 重排前後玩家城集合相等`);
    // 規則：補發的開局州城仍是玩家的、守軍不變
    for (const id of START_CITIES) {
        assert.equals('player', r.after[id]?.ownerId, `${tag} ${id} 仍是玩家的`);
        assert.equals(r.before[id].garrison, r.after[id].garrison, `${tag} ${id} 守軍不變`);
    }
    // 規則：玩家其餘的城守軍也不變
    for (const id of r.beforeMine) assert.equals(r.before[id].garrison, r.after[id].garrison, `${tag} ${id} 守軍不變（全部玩家城）`);
}

export function createEraShiftRefillNeverTakesPlayerCitySuite(): TestSuite {
    const suite = new TestSuite('EraShiftRefillNeverTakesPlayerCity (天下大亂補發開局州城不拿玩家的城)');

    for (const sc of SCENARIOS) {
        suite.test(`${sc.label}：補發名單含玩家的開局州城時，那座城仍是玩家的、守軍不變；玩家城集合不變`, async () => {
            const r = await runCase(sc);
            assertRefillKept(sc, r);
        });
    }

    return suite;
}
