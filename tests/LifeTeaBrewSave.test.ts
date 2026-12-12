// @spec-source → 新手開場規格書 §19（泡茶新手保底）；PROG-2-11993 存檔
import { TestSuite, assert } from './TestRunner';
import { emptyTeaBrewState, isFirstTeaBrew, normalizeTeaBrewState, recordTeaBrew, TEA_BREW_SAVE_KEY } from '../assets/scripts/core/life/LifeTeaBrewSave';
import { LifeWorksLedger, mergeLifeSkillsSave, splitLifeSkillsSave } from '../assets/scripts/core/life/LifeWorks';
import { emptyPracticeQuota } from '../assets/scripts/core/life/LifeSkillPracticeQuota';
import { guardLifeSkillsSave } from '../assets/scripts/core/economy/EconomySaveGuard';

export function createLifeTeaBrewSaveSuite(): TestSuite {
    const suite = new TestSuite('LifeTeaBrewSave (PROG-2-11993)');
    suite.test('空狀態是第一次泡茶；記一次後不再是第一次', () => {
        const s0 = emptyTeaBrewState();
        assert.isTrue(isFirstTeaBrew(s0));
        const s1 = recordTeaBrew(s0);
        assert.equals(1, s1.brewed);
        assert.isTrue(!isFirstTeaBrew(s1));
        assert.equals(0, s0.brewed, '不修改傳入的狀態');
    });
    suite.test('讀檔正規化：舊檔缺欄位、非數字、負數、小數都回合理值', () => {
        assert.equals(0, normalizeTeaBrewState(undefined).brewed);
        assert.equals(0, normalizeTeaBrewState('x').brewed);
        assert.equals(0, normalizeTeaBrewState({}).brewed);
        assert.equals(0, normalizeTeaBrewState({ brewed: -2 }).brewed);
        assert.equals(0, normalizeTeaBrewState({ brewed: NaN }).brewed);
        assert.equals(3, normalizeTeaBrewState({ brewed: 3.7 }).brewed);
    });
    suite.test('存檔往返：merge 寫入保留鍵，split 讀回次數且不污染武將經驗', () => {
        const exp = { 'liu-bei': { cooking: 12 } };
        const saved = mergeLifeSkillsSave(exp, new LifeWorksLedger(), emptyPracticeQuota(), { brewed: 2 });
        assert.isTrue(saved !== undefined);
        assert.equals(2, (saved![TEA_BREW_SAVE_KEY] as unknown as { brewed: number }).brewed);
        const split = splitLifeSkillsSave(saved);
        assert.equals(2, split.teaBrew.brewed);
        assert.equals(12, split.exp["liu-bei"].cooking);
        assert.isTrue(split.exp[TEA_BREW_SAVE_KEY] === undefined, '保留鍵不可被當成武將');
    });
    suite.test('次數為 0 時不寫入存檔欄位（舊檔格式不變）', () => {
        const saved = mergeLifeSkillsSave({}, new LifeWorksLedger(), emptyPracticeQuota(), emptyTeaBrewState());
        assert.isTrue(saved === undefined);
    });
    suite.test('舊檔沒有保留鍵時讀回 0 次（第一次泡茶仍有保底）', () => {
        const split = splitLifeSkillsSave({ liu_bei: { cooking: 5 } } as never);
        assert.equals(0, split.teaBrew.brewed);
        assert.isTrue(isFirstTeaBrew(split.teaBrew));
    });
    suite.test('讀檔防護保留保留鍵的物件值', () => {
        const guarded = guardLifeSkillsSave({ [TEA_BREW_SAVE_KEY]: { brewed: 4 }, liu_bei: { cooking: 1 } }, { warn: () => undefined });
        assert.equals(4, split(guarded).teaBrew.brewed);
    });
    return suite;
}

function split(raw: Record<string, unknown> | undefined): ReturnType<typeof splitLifeSkillsSave> {
    return splitLifeSkillsSave(raw as never);
}
