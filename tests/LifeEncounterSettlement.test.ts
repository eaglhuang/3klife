/**
 * LifeEncounterSettlement.test.ts — 地點偶遇結果套用、存檔欄位讀回、市場行情種子（PROG-2-10846）
 * 覆蓋：好感與銀兩套用、銀兩不夠整件不生效、存檔欄位容錯讀回、存讀後同季不退次數、
 *       行情種子依存檔擁有者與年份區分。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService, PLAYER_SAVE_KEY } from '../assets/scripts/core/services/PlayerSaveService';
import {
    ENCOUNTER_FRIENDSHIP_REASON, LIFE_ENCOUNTER_DATA, isEmptyEncounterState, lifeMarketSeedOf,
    normalizeEncounterState, settleEncounterOutcome, type EncounterSettleSink,
} from '../assets/scripts/core/life/LifeEncounterSettlement';
import { emptyEncounterState, type EncounterOutcome } from '../assets/scripts/ui/life/LifeEncounterModel';

function outcome(friendship?: number, silver?: number): EncounterOutcome {
    return {
        sceneId: 'mil_barracks',
        generalId: 'zhang-fei',
        reply: '…',
        effect: { ...(friendship !== undefined ? { friendship } : {}), ...(silver !== undefined ? { silver } : {}) },
    };
}

/** 假帳本：記錄每次呼叫，銀兩餘額可設定 */
function fakeSink(balance: number): EncounterSettleSink & { calls: string[]; friendships: Array<[string, number, string]> } {
    const state = { balance, calls: [] as string[], friendships: [] as Array<[string, number, string]> };
    return {
        get calls() { return state.calls; },
        get friendships() { return state.friendships; },
        addFriendship(generalId, delta, reason) { state.calls.push('friendship'); state.friendships.push([generalId, delta, reason]); },
        async silverBalance() { return state.balance; },
        async payOutSilver(amount) {
            state.calls.push('spend');
            if (state.balance < amount) return false;
            state.balance -= amount;
            return true;
        },
        async payInSilver(amount) { state.calls.push('credit'); state.balance += amount; },
    };
}

function sessionOn(adapter: MemoryStorageAdapter, seed: number): GameSession {
    const session = new GameSession(seed);
    session.setSaveService(new PlayerSaveService(adapter));
    return session;
}

export function createLifeEncounterSettlementSuite(): TestSuite {
    const suite = new TestSuite('LifeEncounterSettlement (PROG-2-10846)');

    suite.test('好感與銀兩正常套用，回傳實際變化量', async () => {
        const sink = fakeSink(100);
        const result = await settleEncounterOutcome(outcome(3, 15), sink);
        assert.equals(true, result.ok);
        assert.equals(3, (result as { friendship: number }).friendship);
        assert.equals(15, (result as { silver: number }).silver);
        assert.equals(115, await sink.silverBalance());
        assert.equals('zhang-fei', sink.friendships[0][0]);
        assert.equals(3, sink.friendships[0][1]);
        assert.equals(ENCOUNTER_FRIENDSHIP_REASON, sink.friendships[0][2]);
    });

    suite.test('扣銀兩：餘額足夠時扣掉並套用好感', async () => {
        const sink = fakeSink(30);
        const result = await settleEncounterOutcome(outcome(2, -10), sink);
        assert.equals(true, result.ok);
        assert.equals(20, await sink.silverBalance());
        assert.equals(1, sink.friendships.length);
    });

    suite.test('銀兩不夠扣時整件不生效：不扣錢、不加好感', async () => {
        const sink = fakeSink(5);
        const result = await settleEncounterOutcome(outcome(2, -10), sink);
        assert.equals(false, result.ok);
        assert.equals('silver-low', (result as { reason: string }).reason);
        assert.equals(5, await sink.silverBalance());
        assert.equals(0, sink.friendships.length);
    });

    suite.test('只有好感或零效果的選項也能套用', async () => {
        const sink = fakeSink(0);
        const r0 = await settleEncounterOutcome(outcome(), sink);
        assert.equals(true, r0.ok);
        assert.equals(0, sink.friendships.length);
        const r1 = await settleEncounterOutcome(outcome(-2), sink);
        assert.equals(true, r1.ok);
        assert.equals(-2, sink.friendships[0][1]);
    });

    suite.test('讀檔容錯：缺欄位、非物件、壞數值一律回空狀態或丟掉壞項', () => {
        assert.isTrue(isEmptyEncounterState(normalizeEncounterState(undefined)));
        assert.isTrue(isEmptyEncounterState(normalizeEncounterState('oops')));
        assert.isTrue(isEmptyEncounterState(normalizeEncounterState([1, 2])));
        const dirty = normalizeEncounterState({
            seasonIndex: 4.5,
            usedBySeason: { mil_barracks: 1, mil_range: -1, mil_arena: 'x', mil_armory: 2.5 },
            pending: { sceneId: 'mil_barracks' },
        });
        assert.equals(0, dirty.seasonIndex);
        assert.equals(1, dirty.usedBySeason.mil_barracks);
        assert.equals(undefined, dirty.usedBySeason.mil_range);
        assert.equals(undefined, dirty.usedBySeason.mil_arena);
        assert.equals(undefined, dirty.usedBySeason.mil_armory);
        assert.equals(null, dirty.pending);
    });

    suite.test('空狀態判定：只有季序號、次數或待選任一不為空就要存檔', () => {
        assert.isTrue(isEmptyEncounterState(emptyEncounterState()));
        assert.isFalse(isEmptyEncounterState({ seasonIndex: 0, usedBySeason: { mil_range: 1 }, pending: null }));
        assert.isFalse(isEmptyEncounterState({ seasonIndex: 0, usedBySeason: {}, pending: { sceneId: 'mil_range', generalId: 'guan-yu' } }));
    });

    suite.test('行情種子依存檔擁有者與年份區分，同一存檔同一年固定', () => {
        assert.equals(lifeMarketSeedOf('owner-a', 3), lifeMarketSeedOf('owner-a', 3));
        assert.isFalse(lifeMarketSeedOf('owner-a', 3) === lifeMarketSeedOf('owner-b', 3));
        assert.isFalse(lifeMarketSeedOf('owner-a', 3) === lifeMarketSeedOf('owner-a', 4));
    });

    suite.test('地點偶遇資料載入正確（至少一個地點）', () => {
        assert.greaterOrEqual(1, LIFE_ENCOUNTER_DATA.locations.length);
    });

    suite.test('市場行情種子：不同存檔的 seed 不同，且包含存檔擁有者 id', async () => {
        const adapterA = new MemoryStorageAdapter();
        const a = sessionOn(adapterA, 1001);
        a.startNewGame(1001);
        const b = sessionOn(new MemoryStorageAdapter(), 2002);
        b.startNewGame(2002);
        let seedA = '';
        let seedB = '';
        a.setMarketSellSink((ctx) => { seedA = ctx.seed; });
        b.setMarketSellSink((ctx) => { seedB = ctx.seed; });
        assert.isFalse(seedA === '' || seedB === '');
        assert.isFalse(seedA === seedB);
        assert.contains(seedA, a.clanUuid);
    });

    suite.test('地點偶遇存讀後同季不退次數，待選狀態也保留', async () => {
        const adapter = new MemoryStorageAdapter();
        const source = sessionOn(adapter, 1234);
        source.startNewGame(1234);
        const view = source.lifeEncounterModel.encounter('mil_barracks', () => 0);
        assert.isTrue(view !== null);
        await source.save();
        const raw = JSON.parse(JSON.stringify(await adapter.get<unknown>(PLAYER_SAVE_KEY)));
        assert.isTrue(raw?.lifeEncounter !== undefined);

        const restored = sessionOn(adapter, 1234);
        assert.isTrue(await restored.load());
        assert.equals('pending', restored.lifeEncounterModel.blockedReason('mil_barracks'));
        const choice = view!.choices[0].id;
        const settled = await restored.settleLifeEncounter(restored.lifeEncounterModel.choose(choice) as EncounterOutcome, {
            silverBalance: async () => restored.silverLedger.silverBalance(),
            payOutSilver: async (amount) => restored.silverLedger.spendSilver(amount),
            payInSilver: async (amount) => { restored.silverLedger.creditSilver(amount); },
        });
        assert.equals(true, settled.ok);
        assert.equals('exhausted', restored.lifeEncounterModel.blockedReason('mil_barracks'));
    });
    return suite;
}
