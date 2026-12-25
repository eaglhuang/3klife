/**
 * 【現況重現，會紅】比武大會「參戰」很快按兩下：第一下用免費次數，第二下直接扣 30 金（沒有確認，乙類）。
 *
 * 真的：TournamentPanelController、GameSession.playTournament。
 * 假的：武將、黃金錢包、時間（直接給競賽期的時間戳）。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession } from '../../assets/scripts/core/managers/GameSession';
import { TournamentPanelController } from '../../assets/scripts/ui/core/TournamentPanelController';

/* eslint-disable @typescript-eslint/no-require-imports */

const DAY = 24 * 60 * 60 * 1000;

function rig() {
    const session = new GameSession(1);
    session.enrollGenerals([{ id: 'x', name: '甲', faction: 'shu', hp: 1000, str: 90, int: 90, lea: 90 } as never]);
    session.tournamentStatus(0);
    let gold = 1000;
    const panel = new TournamentPanelController({
        now: () => 7 * DAY,
        status: (ms) => session.tournamentStatus(ms),
        register: (ms) => session.registerTournament(ms),
        play: (ms) => session.playTournament(ms, (cost) => (gold >= cost ? ((gold -= cost), true) : false)),
        generalName: () => '甲',
        pendingRewards: (ms) => session.pendingTournamentRewards(ms),
        claimRewards: (ms) => session.claimTournamentRewards(ms, (g) => { gold += g; }),
    });
    return { session, panel, gold: () => gold, left: () => session.tournamentStatus(7 * DAY).entriesLeftToday };
}

export function createTournamentEntryDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('重現：比武大會參戰連按兩次');

    suite.test('對照組 按一次：免費，不扣金', () => {
        const r = rig();
        r.panel.play();
        console.log(`    按一次 扣金=${1000 - r.gold()} 剩餘次數=${r.left()}`);
        assert.equals(1000, r.gold());
    });

    suite.test('按兩次：第二下扣 30 金', () => {
        const r = rig();
        r.panel.play();
        r.panel.play();
        console.log(`    按兩次 扣金=${1000 - r.gold()} 剩餘次數=${r.left()}`);
        assert.equals(1000, r.gold());
    });

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createTournamentEntryDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
