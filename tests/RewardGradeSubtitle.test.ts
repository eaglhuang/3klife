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
import { rewardScreenLayout, type RewardScreenLayout } from '../assets/scripts/ui/core/RewardScreenLayout';

/** 加評級／副標之前量到的版面數值：沒傳資料時必須一模一樣 */
const BEFORE: ReadonlyArray<[number, number, number, number[], number[], number[], number[], number[], number[]]> = [
    [1920, 1080, 1, [360, 200, 1200, 786], [392, 232, 1136, 90], [392, 334, 1136, 340], [392, 690, 1136, 56], [392, 890, 1136, 64], [750, 762, 420, 112]],
    [1080, 1920, 1, [20, 386, 909.5, 1062], [52, 418, 845.5, 90], [52, 520, 845.5, 520], [52, 1056, 845.5, 56], [52, 1352, 845.5, 64], [52, 1128, 845.5, 208]],
    [1920, 1080, 8, [360, 148, 1200, 890], [392, 180, 1136, 90], [392, 282, 1136, 340], [392, 638, 1136, 56], [392, 942, 1136, 64], [392, 710, 272, 100]],
];
const nums = (r: { x: number; y: number; w: number; h: number }): string => [r.x, r.y, r.w, r.h].join(',');
const boxes = (L: RewardScreenLayout): string => [L.card, L.title, L.art, L.source, L.hint, L.gains[0]].map(nums).join('|');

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

    suite.test('沒有評級與副標時版面數值和原本完全相同', () => {
        for (const [w, h, n, ...rects] of BEFORE) {
            const want = rects.map((r) => r.join(',')).join('|');
            for (const extra of [undefined, {}, { grade: false, subtitle: false }]) {
                const L = rewardScreenLayout(w, h, n, extra);
                assert.equals(want, boxes(L));
                assert.equals(null, L.grade);
                assert.equals(null, L.subtitle);
            }
        }
    });

    suite.test('評級在大字上方、副標在大字下一行、都在工錢列之前，直橫版都不超框', () => {
        for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
            for (const n of [1, 3, 8, 16, 30]) {
                for (const extra of [{ grade: true }, { subtitle: true }, { grade: true, subtitle: true }]) {
                    const L = rewardScreenLayout(w, h, n, extra);
                    const tag = `${w}x${h} ${n} ${JSON.stringify(extra)}`;
                    assert.equals(!!(extra as { grade?: boolean }).grade, L.grade !== null, tag);
                    assert.equals(!!(extra as { subtitle?: boolean }).subtitle, L.subtitle !== null, tag);
                    const stack = [L.grade, L.title, L.subtitle, L.art, L.source, L.gains[0], L.hint].filter((r) => r !== null);
                    for (let i = 1; i < stack.length; i++) assert.isTrue(stack[i]!.y >= stack[i - 1]!.y + stack[i - 1]!.h - 0.5, `重疊 ${tag} #${i}`);
                    for (const r of [...stack, ...L.gains]) {
                        assert.isTrue(r!.x >= L.card.x && r!.x + r!.w <= L.card.x + L.card.w + 0.5, `超出左右 ${tag}`);
                        assert.isTrue(r!.y >= L.card.y && r!.y + r!.h <= L.card.y + L.card.h + 0.5, `超出上下 ${tag}`);
                    }
                    assert.isTrue(L.card.y >= 0 && L.card.y + L.card.h <= L.h + 0.5, `卡片超出畫面 ${tag}`);
                }
            }
        }
    });

    return suite;
}
