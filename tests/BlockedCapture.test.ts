/**
 * 抓不到俘虜的戰鬥：不建俘虜，改給虎符與一次頓悟提議。
 */
import * as fs from 'fs';
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const foe = { id: 'foe-1', name: '敵將', cha: 50, luk: 50, int: 60, pol: 40 } as unknown as GeneralConfig;

export function createBlockedCaptureSuite(): TestSuite {
    const suite = new TestSuite('BlockedCapture (抓不到時的替代獎勵)');

    suite.test('擋下時：沒抓過的人回報、不進大牢；大牢裡的人不回報', async () => {
        const session = new GameSession();
        assert.equals('foe-1', (await session.onBlockedCapture(foe))?.targetId);
        assert.equals(0, session.prison.pending.length);
        await session.capturePrisoner(foe);
        assert.equals(null, await session.onBlockedCapture(foe));
    });

    suite.test('首次擊敗帶天生虎符的敵將給一張；再打不重給；開關開著時不走這條', async () => {
        const session = new GameSession();
        const zhao = { ...foe, id: 'zhao-yun', name: '趙雲' } as GeneralConfig;
        // 舊地新戰不另發虎符
        assert.equals(null, (await session.onBlockedCapture(zhao, false))?.tallyName);
        assert.isTrue(!!(await session.onBlockedCapture(zhao))?.tallyName);
        assert.equals(null, (await session.onBlockedCapture(zhao))?.tallyName);
        const cards = (session as unknown as { _tallyCards: Record<string, { templateId: string }> })._tallyCards;
        assert.equals(1, Object.values(cards).filter((c) => c.templateId === 'tiger-tally-long-dan').length);
        session.enrollGenerals([{ id: 'liege-1', name: '主公', int: 50 } as unknown as GeneralConfig]);
        assert.isTrue((await session.equipTally('native-tally:tiger-tally-long-dan', 'liege-1'))?.ok === true);
    });

    suite.test('擋下勝仗後提議一次頓悟；取走就沒了；名冊不夠不提議', async () => {
        const session = new GameSession();
        assert.isFalse(session.victoryEpiphanyDue);
        await session.onBlockedCapture(foe);
        assert.isTrue(session.victoryEpiphanyDue);
        assert.equals(null, session.takeVictoryEpiphany(9999));
        assert.isFalse(session.victoryEpiphanyDue);
    });

    suite.test('頓悟走大廳窗排隊，卡片開著時別的窗要等', () => {
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        assert.isTrue(lobby.includes("this._windows.hold('epiphany'"));
        assert.isTrue(lobby.includes("ids.push('epiphany')"));
    });

    suite.test('同一季問過就不再問（重進大廳也一樣），下一季再問', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore());
        session.enrollGenerals(Array.from({ length: 12 }, (_, i) => ({ id: `g${i}`, name: `將${i}`, int: 50 } as unknown as GeneralConfig)));
        await session.onBlockedCapture(foe);
        assert.equals(500, session.takeVictoryEpiphany(9999)?.cost);
        assert.equals(null, session.takeVictoryEpiphany(9999), '重進大廳再取：沒有第二張卡');
        await session.onBlockedCapture(foe);
        assert.isFalse(session.victoryEpiphanyDue, '同季第二勝');
        await session.advanceSeason();
        await session.onBlockedCapture(foe);
        assert.equals(500, session.takeVictoryEpiphany(9999)?.cost, '下一季');
    });

    suite.test('黃金不夠沒問到不算問過；開場作廢後不補跳', async () => {
        const session = new GameSession();
        session.setRosterStore(new InMemoryRosterStore());
        session.enrollGenerals(Array.from({ length: 12 }, (_, i) => ({ id: `g${i}`, name: `將${i}`, int: 50 } as unknown as GeneralConfig)));
        await session.onBlockedCapture(foe);
        assert.equals(null, session.takeVictoryEpiphany(0));
        await session.onBlockedCapture(foe);
        session.dropVictoryEpiphany();
        assert.equals(null, session.takeVictoryEpiphany(9999));
        await session.onBlockedCapture(foe);
        assert.isTrue(session.victoryEpiphanyDue);
    });

    suite.test('大廳接線：開場中先作廢再排隊', () => {
        const lobby = fs.readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        const drop = lobby.indexOf("this._isNewPlayer || this._isOpeningInProgress() || session.openingPhase !== null) { session.dropVictoryEpiphany(); return; }");
        assert.isTrue(drop >= 0 && drop < lobby.indexOf("this._windows.hold('epiphany'"));
    });

    suite.test('頓悟卡登記為自己會換版面，轉手機時畫面跟著轉', () => {
        const card = fs.readFileSync('assets/scripts/ui/coreux/EpiphanyCardPage.ts', 'utf8');
        assert.isTrue(card.includes('markSelfRedrawing(this._page.node);'));
    });

    suite.test('戰場接線：開關擋下時走替代路徑，且不進大牢', () => {
        const bridge = fs.readFileSync('assets/scripts/battle/views/BattleUIBridge.ts', 'utf8');
        assert.isTrue(bridge.includes('this._settleBlockedCapture(captiveCandidateIds(encounter, egId ?? null));\n          return null;'));
    });

    return suite;
}
