/**
 * WorldSaveIsolation — 天下資料不跨存檔串檔（同一程序內換存檔）。
 *
 * 鎖住四種情境（真的 GameSession，不只測純函式）：
 *  1 讀甲（城主已變動）→ 開新遊戲：城主回開局表，戰事／盟約／諸侯計畫清空。
 *  2 讀甲 → 讀乙：城主、守軍、戰事、盟約、諸侯計畫全是乙的。
 *  3 雲端存檔蓋下來（CloudSaveSync.onConflictResolved）：
 *      3a 伺服器版是別的存檔 → 天下欄位不可沿用本機舊存檔的值。
 *      3b 伺服器版是同一份存檔 → 伺服器不認得的天下欄位保留本機值。
 *  4 v64 舊檔（無天下欄位）讀入：不可留上一個存檔的值。
 *
 * 每個情境結束都把大地圖開關與城主表快取還原，避免污染其他測試。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { CloudSaveSync } from '../assets/scripts/core/managers/CloudSaveSync';
import { SERVER_SAVE_ROOTS } from '../assets/scripts/core/systems/SyncServerRoots';
import {
    buildWorldTableView, currentWorldTable, publishWorldTable, publishedWorldTable, setWorldTableOnForTest, worldTableView,
} from '../assets/scripts/core/world/CityStartOwners';
import { LORD_POLICIES } from '../assets/scripts/shared/lords/LordOrders';
import { createWorldEventQueue, enqueueWorldEvents } from '../assets/scripts/core/systems/RivalWorldEvents';

const SEED_A = 11;
const SEED_B = 22;
const WORLD_KEYS = ['worldCities', 'worldWars', 'worldPacts', 'worldLordPlans', 'worldOfficers', 'worldRulers', 'pendingAcademyYearSeasons'] as const;

function newSession(): GameSession {
    const s = new GameSession();
    s.setRosterStore(new InMemoryRosterStore([{ id: 'zhao-yun', name: '趙雲', faction: 'player' } as never]));
    return s;
}

/** 甲的天下：襄陽被魏奪走、有一場戰事、盟約、諸侯計畫、使者、君主 */
function worldA(): Record<string, unknown> {
    return {
        worldCities: { xiangyang: { ownerId: 'wei', garrison: 300 } },
        worldWars: [{ warId: 'wA', attackerId: 'wei', defenderId: 'player', cityId: 'xiangyang', startSeason: 2, attackerTroops: 900, officerIds: [], allies: [], rounds: [] }],
        worldPacts: [{ a: 'sun', b: 'wei', relation: 40, alliedUntil: 9, truceUntil: 0, grudgeA: 0, grudgeB: 0 }],
        worldLordPlans: { wei: { policy: LORD_POLICIES[2], lastOrders: [], restUntil: 0, lastWarSeason: 2, fatigue: 10 } },
        worldOfficers: { 'ofc-a': { status: 'envoy', withLordId: 'wei', untilSeason: 9 } },
        worldRulers: { wei: { rulerId: 'cao-cao', successions: 1 } },
        pendingAcademyYearSeasons: 2,
    };
}

/** 乙的天下：宛城被吳奪走，沒有戰事與盟約 */
function worldB(): Record<string, unknown> {
    return {
        worldCities: { wan: { ownerId: 'wu', garrison: 120 } },
        worldWars: [],
        worldPacts: [],
        worldLordPlans: { wu: { policy: LORD_POLICIES[1], lastOrders: [], restUntil: 0, lastWarSeason: -1, fatigue: 0 } },
        worldOfficers: {},
        worldRulers: { wu: { rulerId: 'sun-quan', successions: 0 } },
        pendingAcademyYearSeasons: 0,
    };
}

/** 讀入一份存檔（真的 applySnapshot＝讀檔與線上衝突取代共用的路徑） */
async function loadWith(s: GameSession, seed: number, world: Record<string, unknown> | null): Promise<void> {
    const base = newSession();
    base.startNewGame(seed);
    const snap = JSON.parse(JSON.stringify(base.createSnapshot(new Date(0)))) as Record<string, unknown>;
    for (const k of WORLD_KEYS) delete snap[k];
    await s.applySnapshot({ ...snap, ...(world ?? {}) } as never);
}

/** 目前記憶體裡的天下欄位（存檔的樣子） */
function worldOf(s: GameSession): Record<string, unknown> {
    const snap = s.createSnapshot(new Date(0)) as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const k of WORLD_KEYS) out[k] = snap[k] ?? null;
    return out;
}

/** 伺服器（v64）只認白名單欄位：模擬伺服器版存檔 */
function serverCopy(snap: object): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(snap)) if (SERVER_SAVE_ROOTS.includes(k)) out[k] = v;
    return out;
}

/** 開局表（沒有任何存檔覆寫）的城主與州主 */
function startTable(seat: string): { cityOwner: Record<string, string>; provinceOwner: Record<string, string> } {
    return buildWorldTableView(seat, new Set(), null);
}

function assertEmptyWorldTruth(w: Record<string, unknown>, label: string): void {
    assert.equals(JSON.stringify([]), JSON.stringify(w.worldWars ?? []), `${label}：戰事應清空`);
    assert.equals(JSON.stringify([]), JSON.stringify(w.worldPacts ?? []), `${label}：盟約應清空`);
    assert.equals(JSON.stringify({}), JSON.stringify(w.worldLordPlans ?? {}), `${label}：諸侯計畫應清空`);
    assert.equals(JSON.stringify({}), JSON.stringify(w.worldOfficers ?? {}), `${label}：使者應清空`);
    assert.equals(JSON.stringify({}), JSON.stringify(w.worldRulers ?? {}), `${label}：君主應清空`);
}

/** 城主以開局表為準（襄陽、宛城不得是甲或乙的主人以外的值） */
function assertOpeningOwners(s: GameSession, label: string): void {
    const seat = s.playerHallMapSeat;
    const base = startTable(seat).cityOwner;
    const now = worldTableView(seat)!.cityOwner;
    for (const city of ['xiangyang', 'wan']) assert.equals(base[city] ?? '', now[city] ?? '', `${label}：${city} 應為開局表城主`);
}

/** 每個情境前後還原：開關回預設、發布的城主表清掉 */
async function withWorldOn(fn: () => Promise<void>): Promise<void> {
    setWorldTableOnForTest(true);
    publishWorldTable(null);
    try {
        await fn();
    } finally {
        publishWorldTable(null);
        setWorldTableOnForTest(null);
    }
}

export function createWorldSaveIsolationSuite(): TestSuite {
    const suite = new TestSuite('WorldSaveIsolation (天下資料不跨存檔串檔)');

    suite.test('情境1：讀甲（城主已變動）→ 開新遊戲：城主回開局表，戰事／盟約／諸侯計畫清空', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const seat = s.playerHallMapSeat;
            assert.equals('wei', worldTableView(seat)!.cityOwner.xiangyang, '讀甲後襄陽應為魏');
            s.startNewGame(SEED_B + 1);
            const w = worldOf(s);
            assertEmptyWorldTruth(w, '新遊戲');
            assert.equals(startTable(seat).cityOwner.xiangyang ?? '', worldTableView(seat)?.cityOwner.xiangyang ?? '', '新遊戲城主應為開局表');
            assert.isTrue(s.peekLordWorldWar('wA') === undefined, '新遊戲不應查得甲的戰事');
        });
    });

    suite.test('情境1b：讀甲後以同一固定種子開新遊戲（npcPlayerId 相同）：天下欄位仍清空，城主回開局表', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const seat = s.playerHallMapSeat;
            s.startNewGame(SEED_A);
            assertEmptyWorldTruth(worldOf(s), '同種子新遊戲');
            assertOpeningOwners(s, '同種子新遊戲');
            assert.isTrue(s.peekLordWorldWar('wA') === undefined, '同種子新遊戲不應查得甲的戰事');
            assert.equals(startTable(seat).cityOwner.xiangyang ?? '', worldTableView(seat)?.cityOwner.xiangyang ?? '', '同種子新遊戲襄陽應為開局表');
        });
    });

    suite.test('情境2：讀甲 → 讀乙：城主、守軍、戰事、盟約、諸侯計畫全是乙的', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const seat = s.playerHallMapSeat;
            publishWorldTable(buildWorldTableView(seat, new Set(), (s as any)._worldSave.worldCities));
            await loadWith(s, SEED_B, worldB());
            const view = currentWorldTable(seat);
            assert.equals('wu', view.cityOwner.wan, '乙的宛城應為吳');
            assert.equals(startTable(seat).cityOwner.xiangyang ?? '', view.cityOwner.xiangyang ?? '', '甲的襄陽不應殘留');
            const w = worldOf(s);
            assert.equals(120, ((w.worldCities as any).wan.garrison), '乙的守軍');
            assert.isTrue(!((w.worldCities as any).xiangyang), '甲的城不可留在乙');
            assert.equals(0, (w.worldWars as unknown[]).length, '甲的戰事不可留');
            assert.equals(0, (w.worldPacts as unknown[]).length, '甲的盟約不可留');
            assert.isTrue(!(w.worldLordPlans as any).wei, '甲的諸侯計畫不可留');
            assert.isTrue(!(w.worldOfficers as any)['ofc-a'], '甲的使者不可留');
            assert.isTrue(s.peekLordWorldWar('wA') === undefined, '甲的戰事不可查到');
            assert.equals('sun-quan', (w.worldRulers as any).wu.rulerId, '乙的君主');
            assert.isTrue(!(w.worldRulers as any).wei, '甲的君主不可留');
        });
    });

    suite.test('情境3a：雲端蓋下別的存檔 → 天下欄位不沿用本機甲的值', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const cloud = new CloudSaveSync(
                { isServerConfigured: () => true, syncDelta: async () => ({ status: 'synced' }) },
                s,
                () => undefined,
            );
            cloud.onLoaded(s.createSnapshot(new Date(0)));
            // 伺服器上是另一份存檔（乙）
            const other = newSession();
            await loadWith(other, SEED_B, worldB());
            const serverB = serverCopy(other.createSnapshot(new Date(0)));
            await cloud.onConflictResolved({ status: 'server-wins', snapshot: serverB, reason: 'test' });
            const w = worldOf(s);
            assertEmptyWorldTruth(w, '雲端蓋下乙（伺服器無天下欄位）');
            assertOpeningOwners(s, '雲端蓋下乙');
            assert.isTrue(!(w.worldCities as any)?.xiangyang, '甲的襄陽不可保留到乙');
        });
    });

    suite.test('情境3b：雲端蓋下同一份存檔 → 伺服器不認得的天下欄位保留本機值', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const cloud = new CloudSaveSync(
                { isServerConfigured: () => true, syncDelta: async () => ({ status: 'synced' }) },
                s,
                () => undefined,
            );
            cloud.onLoaded(s.createSnapshot(new Date(0)));
            const serverA = serverCopy(s.createSnapshot(new Date(0)));
            await cloud.onConflictResolved({ status: 'server-wins', snapshot: serverA, reason: 'test' });
            const w = worldOf(s);
            assert.equals('wei', (w.worldCities as any).xiangyang.ownerId, '同一份存檔的城主應保留');
            assert.equals(1, (w.worldWars as unknown[]).length, '同一份存檔的戰事應保留');
        });
    });

    suite.test('情境4：v64 舊檔（無天下欄位）讀入：不留上一個存檔的值', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const seat = s.playerHallMapSeat;
            const old = newSession();
            old.startNewGame(SEED_B + 5);
            const oldSnap = JSON.parse(JSON.stringify(old.createSnapshot(new Date(0)))) as Record<string, unknown>;
            for (const k of WORLD_KEYS) delete oldSnap[k];
            await s.applySnapshot(oldSnap as never);
            assertEmptyWorldTruth(worldOf(s), 'v64 舊檔');
            assertOpeningOwners(s, 'v64 舊檔');
        });
    });

    suite.test('情境5：玩到天下階段改變（worldStage 有季紀錄）→ 不重整就開新局：階段回開局值', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            s.startNewGame(SEED_A);
            (s as any)._runWorldStage();
            const before = (s.createSnapshot(new Date(0)) as unknown as Record<string, unknown>).worldStage as { lastSeason: number } | undefined;
            assert.isTrue(!!before && before.lastSeason >= 0, '前置：跑完一季天下大勢後 worldStage.lastSeason 應 >= 0');
            s.startNewGame(SEED_B + 2);
            const after = (s.createSnapshot(new Date(0)) as unknown as Record<string, unknown>).worldStage;
            assert.isTrue(after === undefined, '新遊戲不應帶著上一局的 worldStage');
            assert.equals(-1, (s as any)._worldStage.lastSeason, '新遊戲天下大勢季紀錄應為開局值 -1');
        });
    });

    suite.test('情境6：上一局的季事件佇列與諸侯答應暫存，開新局與讀檔後都清空', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            s.startNewGame(SEED_A);
            (s as any)._worldEvents = enqueueWorldEvents(createWorldEventQueue(), [{ kind: 'probe' } as never]);
            (s as any)._pendingAlly = { nationId: 'wei', generalId: 'g-probe', generalName: '探測', troop: 'x', nationTroops: 1 };
            assert.isTrue(s.peekWorldEvents().length > 0, '前置：季事件佇列應有一筆');
            s.startNewGame(SEED_B + 2);
            assert.equals(0, s.peekWorldEvents().length, '新遊戲不應帶著上一局的季事件');
            assert.isTrue(s.pendingAlly === null, '新遊戲不應帶著上一局的諸侯答應暫存');
            (s as any)._worldEvents = enqueueWorldEvents(createWorldEventQueue(), [{ kind: 'probe' } as never]);
            (s as any)._pendingAlly = { nationId: 'wei', generalId: 'g-probe', generalName: '探測', troop: 'x', nationTroops: 1 };
            await loadWith(s, SEED_B, worldB());
            assert.equals(0, s.peekWorldEvents().length, '讀檔後不應殘留上一份的季事件');
            assert.isTrue(s.pendingAlly === null, '讀檔後不應殘留上一份的諸侯答應暫存');
        });
    });

    suite.test('publish 快取：讀乙後不得仍回傳甲發布的城主表', async () => {
        await withWorldOn(async () => {
            const s = newSession();
            await loadWith(s, SEED_A, worldA());
            const seat = s.playerHallMapSeat;
            publishWorldTable(buildWorldTableView(seat, new Set(), (s as any)._worldSave.worldCities));
            assert.isTrue(!!publishedWorldTable());
            await loadWith(s, SEED_B, worldB());
            assert.isTrue(currentWorldTable(seat).cityOwner.xiangyang !== 'wei', '甲的發布表不可殘留');
        });
    });

    return suite;
}
