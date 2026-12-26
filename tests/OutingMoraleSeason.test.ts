/**
 * OutingMoraleSeason — 出巡民心每季 ±10 上限跨重開（累計存在 cityEconomy.outingSeason）
 *
 * 鎖住：
 * 1. 舊檔沒有 outingSeason：視為 m=0，本季仍有完整 ±10 額度；讀入不壞。
 * 2. 累計存讀往返：重開（存檔再讀）後本季累計還在，同季再加仍受 ±10 限制。
 * 3. 換季惰性歸零：季別不符視為 0，不需換季事件。
 * 4. ±10 上限（正向與負向）與單次 ±5 夾範圍。
 * 5. 季序換算與 GameClock 一致（totalSeasonsElapsed 從 0 起，每 4 季進一年）。
 */
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { PlayerSaveService, type PlayerSaveSnapshot } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import {
    applyOutingMoraleToEconomy, normalizeCityEconomy, outingSeasonKeyOf,
} from '../assets/scripts/core/systems/CityEconomy';

function newSession(adapter = new MemoryStorageAdapter()): GameSession {
    services().initialize();
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(false);
    session.setLifecycle({
        settleSeason: async (r: unknown[]) => ({ roster: r, settlement: { spiritCards: [] } }),
        retireGeneral: async () => { throw new Error('not used'); },
    } as never);
    session.startNewGame(7);
    return session;
}

async function reopen(adapter: MemoryStorageAdapter): Promise<GameSession> {
    const restored = new GameSession();
    restored.setRosterStore(new InMemoryRosterStore([]));
    restored.setSaveService(new PlayerSaveService(adapter));
    assert.isTrue(await restored.load(), 'GameSession 讀檔失敗');
    return restored;
}

export function createOutingMoraleSeasonSuite(): TestSuite {
    const suite = new TestSuite('OutingMoraleSeason (出巡民心每季上限跨重開)');

    suite.test('季序換算：絕對季序從 0 起，每 4 季進一年，與 GameClock 推進一致', () => {
        assert.equals(1, outingSeasonKeyOf(0).y);
        assert.equals(1, outingSeasonKeyOf(0).s);
        assert.equals(1, outingSeasonKeyOf(3).y);
        assert.equals(4, outingSeasonKeyOf(3).s);
        assert.equals(2, outingSeasonKeyOf(4).y);
        assert.equals(1, outingSeasonKeyOf(4).s);
    });

    suite.test('舊檔沒有 outingSeason：讀入不壞、視為 m=0，本季仍有完整 ±10 額度', () => {
        const legacy = normalizeCityEconomy({ population: 80000, morale: 60 }, 0);
        assert.equals(undefined, legacy.outingSeason);
        const r = applyOutingMoraleToEconomy(legacy, 5, 4);
        assert.equals(5, r.applied);
        assert.equals(65, r.state.morale);
        assert.equals(5, r.state.outingSeason?.m as number);
    });

    suite.test('格式不對的 outingSeason 讀入時略過（視為 0），不影響民心與人口', () => {
        const bad = normalizeCityEconomy({ population: 1000, morale: 40, outingSeason: { y: 'x', s: 9, m: -1 } }, 0);
        assert.equals(undefined, bad.outingSeason);
        assert.equals(40, bad.morale);
        assert.equals(1000, bad.population);
    });

    suite.test('±10 上限：同季連加 +5 三次只入 5、5、0；負向同理', () => {
        let st = normalizeCityEconomy({ population: 80000, morale: 50 }, 0);
        const up: number[] = [];
        for (let i = 0; i < 3; i++) {
            const r = applyOutingMoraleToEconomy(st, 5, 8);
            up.push(r.applied);
            st = r.state;
        }
        assert.equals('5,5,0', up.join(','));
        assert.equals(60, st.morale);
        assert.equals(10, st.outingSeason?.m as number);

        let dn = normalizeCityEconomy({ population: 80000, morale: 50 }, 0);
        const down: number[] = [];
        for (let i = 0; i < 3; i++) {
            const r = applyOutingMoraleToEconomy(dn, -5, 8);
            down.push(r.applied);
            dn = r.state;
        }
        assert.equals('-5,-5,0', down.join(','));
        assert.equals(40, dn.morale);
        assert.equals(-10, dn.outingSeason?.m as number, '累計為有號淨額（沿用 applyWriteback 既有語意）');
    });

    suite.test('換季惰性歸零：季別不符時本季已用量視為 0', () => {
        const a = applyOutingMoraleToEconomy(normalizeCityEconomy({ population: 80000, morale: 50 }, 0), 5, 4);
        const b = applyOutingMoraleToEconomy(a.state, 5, 4);
        const full = applyOutingMoraleToEconomy(b.state, 5, 4);
        assert.equals(0, full.applied, '同季已滿 10 不能再加');
        const next = applyOutingMoraleToEconomy(full.state, 5, 5);
        assert.equals(5, next.applied, '換季後重新有 ±10 額度');
        assert.equals(2, next.state.outingSeason?.y as number);
        assert.equals(2, next.state.outingSeason?.s as number);
        assert.equals(5, next.state.outingSeason?.m as number);
    });

    suite.test('存讀往返：重開後本季累計還在，同季再加仍受 ±10 限制（跨重開不歸零）', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = newSession(adapter);
        assert.equals(5, session.applyOutingMorale(5, 0));
        assert.equals(5, session.applyOutingMorale(5, 0));
        assert.equals(0, session.applyOutingMorale(5, 0), '同季到頂');
        assert.equals(70, session.cityMorale);
        await session.save();

        const restored = await reopen(adapter);
        assert.equals(70, restored.cityMorale, '民心與累計同一次存檔');
        assert.equals(0, restored.applyOutingMorale(5, 0), '重開後同季仍已滿 10');
        assert.equals(70, restored.cityMorale);
        assert.equals(5, restored.applyOutingMorale(5, 1), '下一季重新有額度');
        assert.equals(75, restored.cityMorale);
    });

    suite.test('舊存檔（無 outingSeason）載入後，本季第一次出巡仍有完整 ±10', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = newSession(adapter);
        const raw = JSON.parse(JSON.stringify(session.createSnapshot())) as Record<string, unknown>;
        raw.cityEconomy = { population: 80000, morale: 60 };
        await new PlayerSaveService(adapter).save(raw as unknown as PlayerSaveSnapshot);

        const restored = await reopen(adapter);
        assert.equals(60, restored.cityMorale);
        assert.equals(5, restored.applyOutingMorale(5, 0));
        assert.equals(5, restored.applyOutingMorale(5, 0));
        assert.equals(0, restored.applyOutingMorale(5, 0));
    });

    suite.test('換季存讀：上季累計到頂，跨季重開後新季仍可入帳', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = newSession(adapter);
        session.applyOutingMorale(5, 2);
        session.applyOutingMorale(5, 2);
        await session.save();
        const restored = await reopen(adapter);
        assert.equals(5, restored.applyOutingMorale(5, 3), '換季後有額度');
        assert.equals(75, restored.cityMorale);
    });

    return suite;
}
