/**
 * CaptiveSameIdNotice — 待處置俘虜與名冊同 id 時，兩個處置 controller 要給一句提示（不補償）。
 * 活的、陣亡的各一句；session 已註銷牢籍，畫面不能什麼字都沒有。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { GENERAL_STATUS_DEAD } from '../assets/scripts/core/systems/GeneralAging';
import { PrisonerPopupController } from '../assets/scripts/ui/core/PrisonerPopupController';
import { PrisonerDisposalController } from '../assets/scripts/ui/core/PrisonerDisposalController';
const TWIN = { alive: '此人已在你的名冊中，不補償。', dead: '此人已在你的名冊中，且已陣亡，不補償。' };
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const captive = (id: string, gender = '男'): GeneralConfig =>
    ({ id, name: id, gender, age: 25, faction: 'wei', hp: 1000, rarityTier: 'common', cha: 60, luk: 30, int: 70, pol: 50 }) as unknown as GeneralConfig;

type Internals = {
    _roster: { getAll(): GeneralConfig[]; replaceAll(g: GeneralConfig[]): void };
    _military: { cityTroops: number };
};

/** 待處置 x 與名冊 x 並存（讀檔或舊存檔留下的狀態） */
async function sameIdSession(twin: GeneralConfig): Promise<GameSession> {
    const s = new GameSession(11);
    s.setRosterStore(new InMemoryRosterStore([]));
    s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
    s.startNewGame(11);
    s.setRandomSource(() => 0);
    await s.capturePrisoner({ ...captive('x'), gender: '男' } as GeneralConfig);
    const internals = s as unknown as Internals;
    internals._roster.replaceAll([...internals._roster.getAll(), twin]);
    internals._military = { ...internals._military, cityTroops: 5000 };
    return s;
}

const wallet = (gold: number): { gold(): number; spendGold(n: number): boolean } => ({
    gold: () => gold,
    spendGold: () => true,
});

export function createCaptiveSameIdNoticeSuite(): TestSuite {
    const suite = new TestSuite('CaptiveSameIdNotice（待處置與名冊同 id 的提示）');

    suite.test('popup 活的同 id：招募被擋，畫面給活的那句提示', async () => {
        const s = await sameIdSession(captive('x'));
        const c = new PrisonerPopupController({ session: s, wallet: wallet(1_000_000) } as never);
        c.open();
        await c.decide('recruit');
        assert.equals(TWIN.alive, c.getView().texts.powNotice, 'popup 要顯示活的提示');
        assert.equals(0, s.prison.pending.length, '牢籍要清掉');
    });

    suite.test('popup 陣亡的同 id：勸降被擋，畫面給陣亡那句提示', async () => {
        const s = await sameIdSession({ ...captive('x'), status: GENERAL_STATUS_DEAD } as unknown as GeneralConfig);
        const c = new PrisonerPopupController({ session: s, wallet: wallet(0) } as never);
        c.open();
        await c.decide('persuade');
        assert.equals(TWIN.dead, c.getView().texts.powNotice, 'popup 要顯示陣亡的提示');
        assert.equals(0, s.prison.pending.length, '牢籍要清掉');
    });

    suite.test('disposal 活的同 id：確定處置被擋，畫面給活的那句提示', async () => {
        const s = await sameIdSession(captive('x'));
        const c = new PrisonerDisposalController({ session: s, wallet: wallet(1_000_000) } as never);
        c.open();
        assert.isTrue(c.select('recruit'), '前提：招募可選');
        await c.confirm();
        assert.equals(TWIN.alive, c.getView().texts.dispSpeech, 'disposal 要顯示活的提示');
        assert.equals(0, s.prison.pending.length, '牢籍要清掉');
    });

    suite.test('disposal 陣亡的同 id：確定處置被擋，畫面給陣亡那句提示', async () => {
        const s = await sameIdSession({ ...captive('x'), status: GENERAL_STATUS_DEAD } as unknown as GeneralConfig);
        const c = new PrisonerDisposalController({ session: s, wallet: wallet(0) } as never);
        c.open();
        assert.isTrue(c.select('persuade'), '前提：勸降可選');
        await c.confirm();
        assert.equals(TWIN.dead, c.getView().texts.dispSpeech, 'disposal 要顯示陣亡的提示');
        assert.equals(0, s.prison.pending.length, '牢籍要清掉');
    });

    suite.test('沒有同 id 的正常處置：不出現同 id 提示', async () => {
        const s = new GameSession(11);
        s.setRosterStore(new InMemoryRosterStore([]));
        s.setSaveService(new PlayerSaveService(new MemoryStorageAdapter()));
        s.startNewGame(11);
        s.setRandomSource(() => 0);
        await s.capturePrisoner({ ...captive('y'), gender: '男' } as GeneralConfig);
        const c = new PrisonerPopupController({ session: s, wallet: wallet(0) } as never);
        c.open();
        assert.isFalse(/名冊/.test(c.getView().texts.powNotice ?? ''), '沒有同 id 不該出現名冊提示');
    });

    return suite;
}
