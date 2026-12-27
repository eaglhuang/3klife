import { TestSuite, assert } from '../../../../tests/TestRunner';
import { generals, makeSession, PlayerSaveService, MemoryStorageAdapter } from './common';
const R10 = { game: 'fishing', outcome: 'success', bonusRatio: 1, exp: 10 } as any;
export function createUnderscoreIdSuite(): TestSuite {
    const suite = new TestSuite('正式 id 含底線的武將：生活技能經驗與次數');
    const setup = async () => {
        const store = new PlayerSaveService(new MemoryStorageAdapter());
        const s = makeSession(store);
        await s.startNewGameWithStarters(5, generals, {});
        const r = s.enrollGeneratedSpouse('matchmaker:y1:0');
        assert.isTrue(r.ok, 'enroll ' + JSON.stringify(r));
        console.log('  roster ids with _:', s.roster.map((g) => g.id).filter((i) => i.includes('_')).join(', '));
        return { store, s, id: r.generalId! };
    };
    suite.test('對照組：一般武將 id 練習兩次會累積', async () => {
        const { s } = await setup();
        const id = s.roster.find((g) => !g.id.includes('_'))!.id;
        const a = s.applyLifeSkillPractice(id, 'fishing', R10);
        assert.equals(a.expAfter, s.lifeSkills.exp(id, 'fishing'));
    });
    suite.test('配偶練習一次：帳本經驗應等於結算頁的 expAfter', async () => {
        const { s, id } = await setup();
        const a = s.applyLifeSkillPractice(id, 'fishing', R10);
        assert.isTrue(a.ok);
        const got = s.lifeSkills.exp(id, 'fishing');
        assert.equals(a.expAfter, got, id + ' 結算 expAfter=' + a.expAfter + '，帳本讀回=' + got + '；' + JSON.stringify(Object.entries(s.lifeSkills.snapshot()).filter(([k]) => k.startsWith('spouse'))));
    });
    suite.test('子嗣（開局小苗 child_starter_seedling）打工經驗應保留', async () => {
        const { s } = await setup();
        const id = 'child_starter_seedling';
        assert.isTrue(s.roster.some((g) => g.id === id), '名冊沒有小苗');
        s.commitLifeWork(id, 'fishing', 10, s.lifeWorkQuota);
        assert.equals(10, s.lifeSkills.exp(id, 'fishing'), '打工給 10 經驗，讀回 ' + s.lifeSkills.exp(id, 'fishing'));
    });
    suite.test('配偶用完本季練習次數，存讀檔後剩餘次數應仍為 0', async () => {
        const { s, store, id } = await setup();
        while (s.practiceRemaining(id) > 0) assert.isTrue(s.applyLifeSkillPractice(id, 'fishing', R10).ok);
        await s.save();
        const t = makeSession(store);
        assert.isTrue(await t.load());
        assert.equals(0, t.practiceRemaining(id), '讀檔前剩 0 次，讀檔後剩 ' + t.practiceRemaining(id) + ' 次');
    });
    return suite;
}
