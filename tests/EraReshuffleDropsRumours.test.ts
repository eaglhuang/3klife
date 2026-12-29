/**
 * EraReshuffleDropsRumours — 天下大亂重排當季若有未揭穿的假消息（falseIntel），重排後不得套到新勢力。
 *
 * 預設開關（城表開、eraCities／eraChaos／rivalGrowth 關）走舊分支：重排會清天下、戰事、諸侯，
 * 新分支 _applyEraReshuffle 還會清 intelMemo、falseIntel、_rumorAftermath、_pendingAlly；舊分支必須做同樣的清理。
 *
 * 情境：
 *   A 重排（玩家 1 城，諸侯佔比 ≥ 0.9）：換季前放一則假消息（season＝下一季、believed），換季後
 *       rumorAftermathOf(wei) 必須是 undefined，不得有傳聞結果殘留。
 *   B 不重排（玩家 57 城，諸侯只剩 4 座）：同樣放假消息，換季後 rumorAftermathOf(wei) 必須是 true
 *       （對照組，證明這條測試路徑本來會留下傳聞結果）。
 * 固定亂數 0.99，排除一般攻城失城。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { LegacyService } from '../assets/scripts/core/services/LegacyService';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { createRivalWorld, type RivalWorld } from '../assets/scripts/core/systems/RivalNations';
import { homeCityId, setWorldTableOnForTest } from '../assets/scripts/core/world/CityStartOwners';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { CITY_ORDER } from '../assets/scripts/core/world/WorldCityOwnerCode';
import type { WorldCity } from '../assets/scripts/shared/lords/WorldTruth';
import { sys } from 'cc';

const PRE_SEASONS = 3;
const RUMOR_NATION = 'wei';

type Inner = {
    _worldSave: { worldCities?: Record<string, WorldCity>; worldWars?: unknown[] };
    _resetWorldTruth: () => void;
    playerHallMapSeat: string;
};

function seededCities(seat: string, playerCount: number): Record<string, WorldCity> {
    const ids = [...CITY_ORDER];
    const mine = new Set<string>();
    if (playerCount > 0) mine.add(homeCityId(seat));
    for (let i = ids.length - 1; i >= 0 && mine.size < playerCount; i--) mine.add(ids[i]);
    const out: Record<string, WorldCity> = {};
    for (const id of ids) out[id] = mine.has(id) ? { ownerId: 'player', garrison: 9 } : { ownerId: 'wu', garrison: 7 };
    return out;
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

function dominantRivals(): RivalWorld {
    const world = createRivalWorld();
    return { nations: world.nations.map((n) => (n.id === 'wei' ? { ...n, territories: 400 } : n)) };
}

type Outcome = { reset: boolean; aftermath: boolean | undefined };

async function runCase(playerCount: number): Promise<Outcome> {
    services().initialize();
    sys.localStorage.removeItem('CLIENT_DEVICE_ID');
    setWorldTableOnForTest(null);
    setPreviewUrlSwitches(false);
    (globalThis as { location?: { search: string } }).location = { search: '' };
    try {
        const s = build(new MemoryStorageAdapter());
        s.startNewGame(31);
        await s.setRivals(createRivalWorld());
        for (let i = 0; i < PRE_SEASONS; i++) await s.advanceSeason();
        const inner = s as unknown as Inner;
        inner._worldSave = { ...inner._worldSave, worldWars: [], worldCities: seededCities(inner.playerHallMapSeat, playerCount) };
        await s.setRivals(dominantRivals());
        // 換季前放一則未揭穿的假消息：季序與下一季相同，這一季結算時會被處理
        s.falseIntel.set(RUMOR_NATION, { ok: true, nationId: RUMOR_NATION, season: s.nextSeasonIndex, believed: true } as never);
        let reset = false;
        const orig = inner._resetWorldTruth.bind(s);
        inner._resetWorldTruth = () => { reset = true; orig(); };
        await s.advanceSeason();
        return { reset, aftermath: s.rumorAftermathOf(RUMOR_NATION) };
    } finally {
        setWorldTableOnForTest(null);
        setPreviewUrlSwitches(false);
    }
}

export function createEraReshuffleDropsRumoursSuite(): TestSuite {
    const suite = new TestSuite('EraReshuffleDropsRumours (天下大亂重排不把舊假消息套到新勢力)');

    suite.test('A 重排（玩家 1 城）：換季前未揭穿的假消息不得殘留到重排後（rumorAftermathOf 為 undefined）', async () => {
        const r = await runCase(1);
        assert.isTrue(r.reset, 'A 前提：有觸發重排');
        assert.equals(undefined, r.aftermath, 'A 重排後傳聞結果不得殘留');
    });

    suite.test('B 不重排（玩家 57 城）：同樣假消息照常留下傳聞結果（對照組）', async () => {
        const r = await runCase(57);
        assert.isTrue(!r.reset, 'B 前提：未觸發重排');
        assert.equals(true, r.aftermath, 'B 對照：不重排時傳聞結果照常出現');
    });

    return suite;
}
