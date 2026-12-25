/**
 * 【待修重現，目前會紅】快轉跑到一半按「下一季」（或反過來），兩條換季流程交錯執行。
 *
 * 真的：LobbyScene 的 _onClickFastForward／_onClickAdvanceSeason／_advanceSeasonWithSalaries、
 *       GameSession、PlayerSaveService。
 * 假的：儲存後端（用 setTimeout 模擬 IndexedDB 的非同步寫入）、薪俸表讀取、大廳畫面方法。
 */
import { assert, TestSuite } from '../TestRunner';
import { GameSession, InMemoryRosterStore } from '../../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../../assets/scripts/core/storage/MemoryStorageAdapter';
import payrollConfig from '../../assets/resources/data/season-payroll.provisional.json';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

/** IndexedDB 的寫入要等下一個事件循環以後才完成，玩家的點擊插得進來 */
class SlowStorage extends MemoryStorageAdapter {
    async set<T>(key: string, value: T): Promise<void> {
        await new Promise((resolve) => setTimeout(resolve, 2));
        await super.set(key, value);
    }
}

function rig() {
    const { LobbyScene } = require('../../assets/scripts/ui/scenes/LobbyScene');
    const { services } = require('../../assets/scripts/core/managers/ServiceLoader');
    const session = new GameSession(3);
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setSaveService(new PlayerSaveService(new SlowStorage()));

    let payrollRuns = 0;
    const settle = session.settleSeasonPayroll.bind(session);
    session.settleSeasonPayroll = async (config) => {
        const report = await settle(config);
        if (report) payrollRuns++;
        return report;
    };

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
        _advancingSeason: false, _fastForwarding: false, _defenseEncounters: [],
        _blockedByAcademy: () => false, _openYearEndCeremony: () => false, _showMissionReportStack: async () => undefined,
        _eventModals: { reward: async () => undefined, isIdle: () => true, whenIdle: async () => undefined },
    });
    const seasons = (): number => session.gameTime.totalSeasonsElapsed;
    return { lobby, seasons, payroll: () => payrollRuns };
}

const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 1));

async function run(first: '_onClickFastForward' | '_onClickAdvanceSeason', second: '_onClickFastForward' | '_onClickAdvanceSeason') {
    const r = rig();
    const a: Promise<void> = r.lobby[first]();
    await tick();
    const b: Promise<void> = r.lobby[second]();
    await Promise.all([a, b]);
    return { seasons: r.seasons(), payroll: r.payroll() };
}

export function createSeasonAdvanceDoubleClickReproSuite(): TestSuite {
    const suite = new TestSuite('待修重現：換季進行中再按另一顆換季鈕');

    suite.test('對照組 只按一次下一季：推 1 季、發薪 1 次', async () => {
        const r = rig();
        await r.lobby._onClickAdvanceSeason();
        assert.equals(1, r.seasons());
        assert.equals(1, r.payroll());
    });

    suite.test('對照組 下一季連按兩次（同一顆鈕有旗標）：只推 1 季', async () => {
        const seen = await run('_onClickAdvanceSeason', '_onClickAdvanceSeason');
        assert.equals(1, seen.seasons);
    });

    suite.test('對照組 只按快轉：推的季數與發薪次數相同', async () => {
        const r = rig();
        await r.lobby._onClickFastForward();
        console.log(`    [對照] 快轉 seasons=${r.seasons()} payroll=${r.payroll()}`);
        assert.equals(r.seasons(), r.payroll());
    });

    suite.test('快轉途中按下一季：第二下應該被忽略', async () => {
        const control = rig();
        await control.lobby._onClickFastForward();
        const seen = await run('_onClickFastForward', '_onClickAdvanceSeason');
        console.log(`    快轉+下一季 seasons=${seen.seasons} payroll=${seen.payroll}`);
        assert.equals(control.seasons(), seen.seasons);
        assert.equals(seen.seasons, seen.payroll);
    });

    suite.test('下一季途中按快轉：不可漏發某一季的薪俸', async () => {
        const seen = await run('_onClickAdvanceSeason', '_onClickFastForward');
        console.log(`    下一季+快轉 seasons=${seen.seasons} payroll=${seen.payroll}`);
        assert.equals(seen.seasons, seen.payroll);
    });

    return suite;
}

if (require.main === module) {
    const { TestRunner } = require('../TestRunner') as typeof import('../TestRunner');
    const runner = new TestRunner();
    runner.register(createSeasonAdvanceDoubleClickReproSuite());
    void runner.runAll().then((s) => process.exit(s.failed > 0 ? 1 : 0));
}
