// @spec-source → 存檔失敗要讓玩家知道（cloud/D-quality save-size-and-quota ③）
import { TestSuite, assert } from './TestRunner';
import { GameSession, InMemoryRosterStore } from '../assets/scripts/core/managers/GameSession';
import { readJson } from './FirstYearSpringStreet.test';

const quota = (): Error => Object.assign(new Error('quota'), { name: 'QuotaExceededError' });

async function make() {
    const session = new GameSession();
    session.setRosterStore(new InMemoryRosterStore([]));
    session.setGeneralTemplates(readJson('generals'));
    session.configureFamily(readJson('family-config'));
    await session.startNewGameWithStarters(5, readJson('generals'));
    const disk: any[] = [];
    const state = { fail: false };
    session.setSaveService({ load: async () => null, save: async (snap: unknown) => { if (state.fail) throw quota(); disk.push(JSON.parse(JSON.stringify(snap))); } } as never);
    session.setAutoSave(true);
    return { session, disk, state };
}

export function createSaveFailureNoticeSuite(): TestSuite {
    const suite = new TestSuite('SaveFailureNotice 存檔失敗讓玩家知道');

    suite.test('換季寫檔失敗：照常回傳、亮旗標；存好前不可再換季', async () => {
        const { session, disk, state } = await make();
        const before = session.gameTime.totalSeasonsElapsed;
        state.fail = true;
        await session.advanceSeason();
        assert.equals(before + 1, session.gameTime.totalSeasonsElapsed);
        assert.isTrue(session.saveFailing);
        assert.equals(0, disk.length, '磁碟停在上一季');
        await session.holdSeasonSaves()();

        let blocked = false;
        await session.advanceSeason().catch(() => { blocked = true; });
        assert.isTrue(blocked);
        assert.equals(before + 1, session.gameTime.totalSeasonsElapsed, '沒有再往前');

        state.fail = false;
        assert.isTrue(await session.retrySave());
        assert.isFalse(session.saveFailing);
        assert.equals(1, disk.length);
    });

    suite.test('不等結果的存檔失敗：接住、亮旗標，下次成功收掉', async () => {
        const { session, state } = await make();
        state.fail = true;
        (session as any)._saveQuietly();
        await new Promise((r) => setTimeout(r, 0));
        assert.isTrue(session.saveFailing);
        state.fail = false;
        (session as any)._saveQuietly();
        await new Promise((r) => setTimeout(r, 0));
        assert.isFalse(session.saveFailing);
    });

    suite.test('沒有任何沒接失敗的 void this.save()', () => {
        const source = require('fs').readFileSync('assets/scripts/core/managers/GameSession.ts', 'utf8');
        assert.equals(0, source.split('void this.save();').length - 1);
    });

    return suite;
}
