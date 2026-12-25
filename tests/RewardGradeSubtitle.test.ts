/**
 * RewardGradeSubtitle — 領獎通知的選填「評級」與「副標」
 *
 * 鎖住：不傳時 notice 不帶新欄位、不出評級與副標；評級三種都有對應文字（大成功／還行／搞砸）；
 * 副標是呼叫端已翻好的字，原樣回傳、不再翻譯；workWageNotice 第四個選填參數帶入評級與副標。
 */
import { assert, TestSuite } from './TestRunner';
import {
    rewardGradeText, rewardNotice, rewardSubtitle, workWageNotice,
} from '../assets/scripts/core/reward/RewardScreenLogic';

export function createRewardGradeSubtitleSuite(): TestSuite {
    const suite = new TestSuite('RewardGradeSubtitle (領獎評級與副標)');

    suite.test('不傳評級與副標時外觀不變：不帶新欄位、不出評級與副標', () => {
        const notice = workWageNotice('gen-a', '甲', 120);
        assert.isTrue(notice !== null);
        assert.equals(undefined, notice!.grade);
        assert.equals(undefined, notice!.subtitle);
        assert.equals(null, rewardGradeText(notice!));
        assert.equals(null, rewardSubtitle(notice!));
    });

    suite.test('三種評級對應 大成功／還行／搞砸 的翻譯鍵', () => {
        const pick = (grade: 'great' | 'ok' | 'fail') => rewardGradeText(workWageNotice('gen-a', '甲', 120, { grade })!)!;
        assert.equals('大成功', pick('great').zhTW);
        assert.equals('ui.reward.grade.great', pick('great').key);
        assert.equals('還行', pick('ok').zhTW);
        assert.equals('ui.reward.grade.ok', pick('ok').key);
        assert.equals('搞砸', pick('fail').zhTW);
        assert.equals('ui.reward.grade.fail', pick('fail').key);
    });

    suite.test('副標是呼叫端已翻好的字，原樣回傳不再翻譯', () => {
        const notice = workWageNotice('gen-a', '甲', 120, { subtitle: '甲笑著把工錢交給家裡' });
        assert.equals('甲笑著把工錢交給家裡', rewardSubtitle(notice!)!);
        assert.equals(null, rewardGradeText(notice!));
    });

    suite.test('rewardNotice 本身不帶評級與副標時，既有通知行為不變', () => {
        const notice = rewardNotice('work', { gold: 5 }, ['gen-a'], 'town');
        assert.equals(null, rewardGradeText(notice!));
        assert.equals(null, rewardSubtitle(notice!));
    });

    return suite;
}
