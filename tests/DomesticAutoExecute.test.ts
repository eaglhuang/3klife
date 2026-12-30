/**
 * DomesticAutoExecute.test.ts — 自動治理開著、玩家整季沒做內政，換季時照建議做一次（PROG-2-12384）
 *
 * Unity 對照：像在同一個 App 裡把自動治理打開，推進一季，看有沒有多拿一次、重開後會不會又拿一次。
 */
import { assert, TestSuite } from './TestRunner';
import { GameSession, InMemoryRosterStore, SeasonAdvancedPayload } from '../assets/scripts/core/managers/GameSession';
import { PlayerSaveService } from '../assets/scripts/core/services/PlayerSaveService';
import { MemoryStorageAdapter } from '../assets/scripts/core/storage/MemoryStorageAdapter';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import { autoDomesticLine } from '../assets/scripts/ui/core/DomesticPanelController';

function general(id: string, stat: number): GeneralConfig {
    return { id, name: id, faction: 'shu', gender: '男', age: 30, hp: 1000, maxLifespan: 70, str: stat, int: stat, pol: stat, cha: stat } as unknown as GeneralConfig;
}

function setup(adapter = new MemoryStorageAdapter(), autoSave = false): GameSession {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([general('a', 80), general('b', 60)]));
    session.setSaveService(new PlayerSaveService(adapter));
    session.setAutoSave(autoSave);
    session.setLifecycle({
        settleSeason: async (r: GeneralConfig[]) => ({ roster: r, settlement: { spiritCards: [] } }),
        retireGeneral: async () => { throw new Error('not used'); },
    } as never);
    // 與大廳相同：手動按按鈕和換季自動做共用這一條
    session.bindDomesticRunner((task) => session.chooseDomesticTask(task));
    return session;
}

/** 開局、派 a 種田、糧草壓到很低，讓建議一定是種田 */
function hungry(session: GameSession): void {
    session.startNewGame(3);
    assert.isTrue(session.assignGovernor('farming', 'a').ok);
    session.adjustFood(-100000);
}

export function createDomesticAutoExecuteSuite(): TestSuite {
    const suite = new TestSuite('DomesticAutoExecute（換季照建議自動做 PROG-2-12384）');

    suite.test('開關關著：沒有建議，換季也不做', async () => {
        const session = setup();
        hungry(session);
        assert.equals(null, session.domesticSuggestion);
        const payload: SeasonAdvancedPayload = await session.advanceSeason();
        assert.equals(undefined, payload.autoDomestic);
        assert.equals(null, session.domesticLog.lastSeason);
    });

    suite.test('開著沒理：換季照建議做一次，金額等於預覽產出，並回報誰做了什麼', async () => {
        const session = setup();
        hungry(session);
        session.setAutoGovernance(true);
        assert.equals('farming', session.domesticSuggestion?.task);
        assert.equals('a', session.domesticSuggestion?.governorUid);
        const season = session.gameTime.totalSeasonsElapsed;
        const payload = await session.advanceSeason();
        assert.equals(260, payload.autoDomestic?.amount, '100 + 政治 80 × 2');
        assert.equals('a', payload.autoDomestic?.governorName);
        assert.equals(season, session.domesticLog.lastSeason, '算在剛結束的那一季');
        assert.equals('自動治理：a這季去種田，糧草 +260', autoDomesticLine(undefined, payload.autoDomestic!));
        assert.equals('自動治理：聽b的建議，這季練兵，兵源 +80', autoDomesticLine(undefined, { task: 'arms', resource: 'cityTroops', amount: 80, raiserName: 'b', governorName: null }));
        assert.isTrue(JSON.stringify(payload.seasonReportSections).includes('內政：自動治理請a做了農耕（糧草 +260）'), '季報也寫明是誰做的');
        assert.isTrue(session.domesticSuggestion !== null, '新的一季重新建議');
    });

    suite.test('手動做過就不再做', async () => {
        const session = setup();
        hungry(session);
        session.setAutoGovernance(true);
        assert.isTrue((await session.chooseDomesticTask('arms')).ok);
        assert.equals(null, session.domesticSuggestion);
        const payload = await session.advanceSeason();
        assert.equals(undefined, payload.autoDomestic);
        assert.isTrue(!JSON.stringify(payload.seasonReportSections).includes('自動治理'));
        assert.equals('arms', session.domesticLog.lastTask);
    });

    suite.test('重載不重複發：換季途中斷掉，讀檔後再換季不會再拿一次', async () => {
        const adapter = new MemoryStorageAdapter();
        const session = setup(adapter, true);
        hungry(session);
        session.setAutoGovernance(true);
        await session.save();
        // 在自動執行入帳並存檔之後、換季結算途中中斷
        session.setLifecycle({ settleSeason: async () => { throw new Error('中斷'); } } as never);
        let broke = false;
        try { await session.advanceSeason(); } catch { broke = true; }
        assert.isTrue(broke);
        const reloaded = setup(adapter, true);
        assert.isTrue(await reloaded.load());
        assert.equals(260, reloaded.military.food, '已入帳的那一次有存到');
        assert.equals(null, reloaded.domesticSuggestion, '這季已做過');
        const payload = await reloaded.advanceSeason();
        assert.equals(undefined, payload.autoDomestic);
    });

    suite.test('黃金走錢包只發一次；錢包沒接上就不選賺黃金', async () => {
        const session = setup();
        session.startNewGame(3);
        assert.isTrue(session.assignGovernor('commerce', 'a').ok);
        session.setAutoGovernance(true);
        session.adjustFood(1000);
        assert.equals('diplomacy', session.domesticSuggestion?.task, '沒有錢包時改交朋友');
        let gold = 0;
        (session as unknown as { _missionWallet: unknown })._missionWallet = { gold: () => gold, spend: () => false, grant: (n: number) => { gold += n; } };
        session.bindDomesticRunner((task) => session.chooseDomesticTask(task, (n) => { gold += n; }));
        assert.equals('commerce', session.domesticSuggestion?.task);
        const before = session.domesticLog.lastSeason;
        const payload = await session.advanceSeason();
        assert.equals(null, before);
        assert.equals(290, payload.autoDomestic?.amount, '50 + 魅力 80 × 3');
        assert.isTrue(gold >= 290 && gold < 580, '只發一次（另含既有人口紅利）');
    });

    suite.test('還沒進過大廳（沒登記執行方式）：換季不做，也不佔掉那一季', async () => {
        const session = setup();
        hungry(session);
        session.setAutoGovernance(true);
        session.bindDomesticRunner(null as never);
        assert.equals(undefined, (await session.advanceSeason()).autoDomestic);
        assert.equals(null, session.domesticLog.lastSeason);
    });

    suite.test('兵源已滿時不建議練兵', () => {
        const session = setup();
        session.startNewGame(3);
        session.setAutoGovernance(true);
        assert.equals(session.military.cityTroopsCap, session.military.cityTroops);
        assert.isTrue(session.domesticSuggestion?.task !== 'arms');
    });

    return suite;
}
