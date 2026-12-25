/**
 * 【量測用】SeasonAdvanceDoubleClick 的補充：守城遭遇不清空（正式資料的情形），加上有階級的武將，算漏掉一季的實際差額。
 * 真的：LobbyScene 換季兩支、GameSession、PlayerSaveService、發薪與收成資料表。假的：武將、儲存後端、畫面方法。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import payrollConfig from '../../assets/resources/data/season-payroll.provisional.json';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

let writes = 0;
class SlowStorage extends MemoryStorageAdapter {
    async set<T>(key: string, value: T): Promise<void> {
        writes++;
        await new Promise((resolve) => setTimeout(resolve, 2));
        await super.set(key, value);
    }
}

const IDS = ['cao-cao', 'liu-bei', 'sun-quan', 'zhuge-liang', 'zhou-yu', 'guan-yu', 'zhang-fei', 'zhao-yun', 'lu-bu', 'sima-yi'];

function rig(generals: number, rank: number) {
    const { LobbyScene } = require('../../assets/scripts/ui/scenes/LobbyScene');
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const session = new GameSession(3);
    const roster = Array.from({ length: generals }, (_, i) => ({ id: IDS[i], name: `將${i}`, age: 25, generalRank: rank, str: 50, lea: 50, int: 50, pol: 50, cha: 50, luk: 50, hp: 100, sp: 100, faction: 'player', status: 'active' }));
    session.setRosterStore(new InMemoryRosterStore(roster as any));
    session.setSaveService(new PlayerSaveService(new SlowStorage()));
    const reports: any[] = [];
    const settle = session.settleSeasonPayroll.bind(session);
    session.settleSeasonPayroll = async (config) => { const r = await settle(config); if (r) reports.push(r); return r; };
    const svc = services();
    Object.assign(svc, {
        session,
        resource: { loadJson: async () => payrollConfig },
        event: { emit: () => undefined, on: () => () => undefined },
        i18n: { t: (k: string) => k, tr: (_k: string, zh: string) => zh, currentLocale: 'zh-TW' },
    });
    Object.defineProperty(svc, 'api', { configurable: true, get: () => null });
    const lobby: any = Object.create(LobbyScene.prototype);
    Object.defineProperty(lobby, 'isValid', { value: true });
    Object.defineProperty(lobby, 'node', { value: { isValid: true } });
    const noop = (): undefined => undefined;
    for (const name of ['_refreshLobbyHallTopbar', '_refreshHallBoard', '_collapseCityHubSubMenu', '_fileSeasonSheets', '_buildSeasonNewsView',
        '_fileSeasonDigest', '_openSeasonChronicle', '_syncSeasonEventPopup', '_syncLineagePopup', '_refreshDomestic', '_missionRewardNotice',
        '_openMarriageProposalPopupIfPending', '_maybeTriggerJealousy', '_refreshTodayThree', '_endSeasonPopupQueue', '_refreshSeasonSkipAll']) lobby[name] = noop;
    Object.assign(lobby, {
        _advancingSeason: false, _fastForwarding: false, _defenseEncounters: [{ id: 'defense', battleKind: 'defense' }],
        _blockedByAcademy: () => false, _openYearEndCeremony: () => false, _showMissionReportStack: async () => undefined,
        _eventModals: { reward: async () => undefined, isIdle: () => true, whenIdle: async () => undefined },
    });
    const state = () => ({
        seasons: session.gameTime.totalSeasonsElapsed, payroll: reports.length,
        treasury: session.treasuryGold, food: session.military.food,
        work: reports.reduce((n, r) => n + r.work.reduce((m: number, w: any) => m + w.gold, 0), 0),
    });
    return { lobby, session, state };
}

async function run(generals: number, rank: number, double: boolean) {
    const r = rig(generals, rank);
    writes = 0;
    const a: Promise<void> = r.lobby._onClickFastForward();
    if (double) {
        await new Promise((resolve) => setTimeout(resolve, 1));
        await Promise.all([a, r.lobby._onClickAdvanceSeason()]);
    } else await a;
    return { ...r.state(), writes };
}

export function createSeasonDefenseDoubleClickSuite(): TestSuite {
    const suite = new TestSuite('量測：守城未打時快轉中按下一季');
    for (const [generals, rank] of [[5, 0], [5, 2], [10, 3]]) {
        suite.test(`${generals} 名、階級 ${rank}：推同樣季數，發薪次數要相同`, async () => {
            const control = await run(generals, rank, false);
            const seen = await run(generals, rank, true);
            console.log('    對照', JSON.stringify(control));
            console.log('    連按', JSON.stringify(seen));
            assert.equals(control.seasons, seen.seasons);
            assert.equals(control.payroll, seen.payroll);
        });
    }
    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createSeasonDefenseDoubleClickSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
