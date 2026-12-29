/** 待處置俘虜與名冊同 id（讀檔或舊存檔造成）：處置時不扣城市兵、不把俘虜當成入冊成功，牢籍照清（比照 _dropJoinedPrisoner） */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { GENERAL_STATUS_DEAD } from '../assets/scripts/core/systems/GeneralAging';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { setPreviewUrlSwitches } from '../assets/scripts/core/systems/PreviewUrl';

const captive = (id: string): GeneralConfig =>
    ({ id, name: id, gender: '男', age: 25, faction: 'wei', hp: 1000, rarityTier: 'common', cha: 60, luk: 30, int: 70, pol: 50 }) as unknown as GeneralConfig;

type Internals = {
    _roster: { getAll(): GeneralConfig[]; replaceAll(g: GeneralConfig[]): void };
    _military: { cityTroops: number };
};

/** 造出「待處置 x」與「名冊已有 x」並存的狀態（讀檔或舊存檔會留下這種狀態） */
async function sameIdState(twin: GeneralConfig, store?: MemoryStorageAdapter, gender: '男' | '女' = '男'): Promise<GameSession> {
    const s = new GameSession(11);
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(store ?? new MemoryStorageAdapter()));
    s.startNewGame(11);
    s.setRandomSource(() => 0);
    await s.capturePrisoner({ ...captive('x'), gender } as GeneralConfig);
    const internals = s as unknown as Internals;
    internals._roster.replaceAll([...internals._roster.getAll(), twin]);
    internals._military = { ...internals._military, cityTroops: 5000 };
    return s;
}

const troopsOf = (s: GameSession): number => (s as unknown as Internals)._military.cityTroops;

export function createCaptiveSameIdJoinSuite(): TestSuite {
    const suite = new TestSuite('CaptiveSameIdJoin（待處置俘虜與名冊同 id）');

    suite.test('活的同 id：招募不扣城市兵、不算入冊，牢籍清掉', async () => {
        const s = await sameIdState(captive('x'));
        const r = await s.resolvePrisoner('x', 'recruit', { gold: 1_000_000 });
        assert.isTrue(!r || !r.joined, '同 id 不應判定為招降／招募成功');
        assert.equals(5000, troopsOf(s), '城市兵不扣');
        assert.equals(0, s.prison.pending.length + s.prison.prisoners.length, '牢籍要清掉');
        assert.equals(1, s.roster.filter((g) => g.id === 'x').length, '名冊只有一位 x');
    });

    suite.test('陣亡的同 id：招降不算入冊，名冊仍是那位陣亡者，牢籍清掉', async () => {
        const s = await sameIdState({ ...captive('x'), status: GENERAL_STATUS_DEAD } as unknown as GeneralConfig);
        const r = await s.resolvePrisoner('x', 'persuade');
        assert.isTrue(!r || !r.joined, '同 id 不應判定為招降成功');
        assert.equals(0, s.prison.pending.length, '牢籍要清掉');
        const row = s.roster.filter((g) => g.id === 'x');
        assert.equals(1, row.length, '名冊只有一位 x');
        assert.equals(GENERAL_STATUS_DEAD, (row[0] as unknown as { status?: string }).status, '仍是陣亡');
    });

    suite.test('同 id 送禮（女俘虜）：回無事發生、不判定有禮，牢籍清掉', async () => {
        const s = await sameIdState(captive('x'), undefined, '女');
        const r = await s.giftPrisoner('x', 1_000_000);
        assert.isTrue(!r || !r.ok, '同 id 送禮不應算成功（呼叫端不扣黃金）');
        assert.equals(0, s.prison.pending.length, '牢籍要清掉');
        assert.equals(1, s.roster.filter((g) => g.id === 'x').length, '名冊只有一位 x');
    });

    suite.test('同 id 送禮（powFour 四選一）：回無事發生、不判定有禮，牢籍清掉', async () => {
        const host = globalThis as { location?: { search?: string } };
        const old = host.location;
        host.location = { search: '?powFour=1' };
        setPreviewUrlSwitches(true);
        try {
            const s = await sameIdState(captive('x'));
            const r = await s.giftCaptive('x', 1_000_000);
            assert.isTrue(!r || !r.ok, '同 id 送禮不應算成功（呼叫端不扣黃金）');
            assert.equals(0, s.prison.pending.length, '牢籍要清掉');
            assert.equals(1, s.roster.filter((g) => g.id === 'x').length, '名冊只有一位 x');
        } finally {
            setPreviewUrlSwitches(false);
            host.location = old;
        }
    });

    suite.test('存檔→讀檔後：同 id 的處置行為不變', async () => {
        const store = new MemoryStorageAdapter();
        const a = await sameIdState(captive('x'), store);
        a.setAutoSave(false);
        await a.save();
        const b = new GameSession(11);
        b.setRosterStore(new InMemoryRosterStore([]));
        b.setSaveService(new PlayerSaveService(store));
        assert.isTrue(await b.load(), '前提：讀得到存檔');
        b.setRandomSource(() => 0);
        const before = troopsOf(b);
        const r = await b.resolvePrisoner('x', 'recruit', { gold: 1_000_000 });
        assert.isTrue(!r || !r.joined, '讀檔後同 id 不應判定為招募成功');
        assert.equals(before, troopsOf(b), '讀檔後城市兵不扣');
        assert.equals(0, b.prison.pending.length, '讀檔後牢籍要清掉');
        assert.equals(1, b.roster.filter((g) => g.id === 'x').length, '讀檔後名冊只有一位 x');
    });

    return suite;
}
