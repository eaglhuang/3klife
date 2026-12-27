// @spec-source → 年終典禮開著時被關掉：重開後由「上一年有典禮分數、榮譽牆沒歸檔」推算，補播一次
import { readFileSync } from 'fs';
import { TestSuite, assert } from './TestRunner';
import { GameSession } from '../assets/scripts/core/managers/GameSession';
import { services } from '../assets/scripts/core/managers/ServiceLoader';
import { readJson } from './FirstYearSpringStreet.test';
import { unwatchedCeremonyYear, unfinishedCeremonyYear } from '../assets/scripts/core/systems/YearEndSettlement';

export function createCeremonyReplaySuite(): TestSuite {
    const suite = new TestSuite('CeremonyReplay 典禮補播');

    suite.test('只補上一年：有分數、沒歸檔才算沒走完', () => {
        const record = { year: 3, score: 900 };
        assert.equals(3, unfinishedCeremonyYear(record, 4, []));
        assert.equals(3, unfinishedCeremonyYear(record, 4, [1]), '更早缺的不理');
        assert.equals(0, unfinishedCeremonyYear(record, 4, [3]), '走完了');
        assert.equals(0, unfinishedCeremonyYear(record, 5, []), '多年前的不補');
        assert.equals(0, unfinishedCeremonyYear(record, 3, []));
        assert.equals(0, unfinishedCeremonyYear(null, 4, []), '舊存檔沒有分數');
    });

    suite.test('大廳掛好時會走補播；補播不重發已入帳的獎', () => {
        const lobby = readFileSync('assets/scripts/ui/scenes/LobbyScene.ts', 'utf8');
        const body = lobby.slice(lobby.indexOf('private _reopenUnwatchedCeremony'));
        const restore = body.indexOf('restoreUnfinishedCeremony(');
        assert.isTrue(restore > 0 && restore < body.indexOf('retryYearEndReward('), '先裝回典禮結果再補送');
        const panels = readFileSync('assets/scripts/ui/scenes/lobby/LobbySeasonPanels.ts', 'utf8');
        const fn = panels.slice(panels.indexOf('export function restoreUnfinishedCeremony'));
        assert.isTrue(fn.slice(0, 1400).includes('canResendYearEndReward(year)'));
    });

    suite.test('重開裝回典禮：年份回到未看完；歸檔後不再裝', async () => {
        const { restoreUnfinishedCeremony } = require('../assets/scripts/ui/scenes/lobby/LobbySeasonPanels');
        services().initialize();
        // 換一份獨立的 session：別的套件掛在全域 session 上的換季演出不可被本測試推進
        const registry = services() as any;
        const shared = registry.session;
        const session = new GameSession() as any;
        registry.session = session;
        try {
        session.setGeneralTemplates(readJson('generals'));
        session.configureFamily(readJson('family-config'));
        await session.startNewGameWithStarters(5, readJson('generals'));
        for (let i = 0; i < 4; i += 1) await session.advanceSeason();
        await session.recordYearEndCeremonyScore(1, 1100);
        const ctx = { panelT: (key: string) => key };
        assert.equals(1, restoreUnfinishedCeremony(ctx));
        assert.equals(1, unwatchedCeremonyYear(session.clanUuid));
        assert.equals(0, restoreUnfinishedCeremony(ctx), '同一次執行不重裝');
        await session.archiveYearEndHonor({ year: 1, entries: [] });
        assert.isTrue(session.honorWallSlice().honorWallRecords.some((r: any) => r.year === 1));
        } finally { registry.session = shared; }
    });

    return suite;
}
