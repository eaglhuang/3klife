/**
 * UnboundBattleGold — 任務錢包還沒綁上時的戰勝黃金：綁上後補發一次
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore, type HallMissionWallet } from '../assets/scripts/core/managers/GameSession';
import { BATTLE_AFTERMATH_TUNING } from '../assets/scripts/core/systems/BattleAftermath';
import { realBundle } from './mission/missionTestKit';

function wallet(): HallMissionWallet & { amount: () => number } {
    let gold = 0;
    return { gold: () => gold, spend: (n: number) => { gold -= n; return true; }, grant: (n: number) => { gold += n; }, amount: () => gold };
}

/** 直接走戰後獎懲（private），回傳這場該給的勝利黃金 */
function win(session: GameSession): number {
    (session as unknown as { _applyBattleAftermath(o: string, lost: number): unknown })._applyBattleAftermath('win', 0);
    return BATTLE_AFTERMATH_TUNING.rewards.win.gold;
}

function newSession(): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    return session;
}

export function createUnboundBattleGoldSuite(): TestSuite {
    const suite = new TestSuite('UnboundBattleGold');

    suite.test('未綁錢包打贏：綁上後補發一次，再綁不重複', () => {
        const session = newSession();
        const gold = win(session) + win(session);
        const w = wallet();
        session.bindMissionData(realBundle(), w);
        assert.equals(gold, w.amount());
        session.bindMissionData(realBundle(), w);
        assert.equals(gold, w.amount(), '重綁不再補');
    });

    suite.test('已綁錢包：當場入帳，之後重綁不補', () => {
        const session = newSession();
        const w = wallet();
        session.bindMissionData(realBundle(), w);
        const gold = win(session);
        session.bindMissionData(realBundle(), w);
        assert.equals(gold, w.amount());
    });

    suite.test('換檔／開新局作廢暫記的黃金', () => {
        const session = newSession();
        win(session);
        (session as unknown as { _dropBattles(): void })._dropBattles();
        const w = wallet();
        session.bindMissionData(realBundle(), w);
        assert.equals(0, w.amount());
    });

    return suite;
}
