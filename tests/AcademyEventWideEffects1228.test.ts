/** 橫拿事件選項要寫出效果；教官就是學生本人時，好感那行不寫自己的名字 */
import { assert, TestSuite } from './TestRunner';
import { academyEventPageLayout } from '../assets/scripts/ui/coreux/AcademyEventPageLayout';
import { schoolOptionEffect } from '../assets/scripts/ui/core/AcademyEventPageModel';

export function createSuite(): TestSuite {
    const suite = new TestSuite('AcademyEventWideEffects1228', 1);

    suite.test('橫拿三選項：每顆鈕下寫效果、都在畫面內不重疊', () => {
        const view = {
            mode: 'direct' as const, kicker: '校內事件', title: '夜讀', scene: '燈下有人邀你一起讀兵書。', hint: '',
            labels: ['一起讀到天亮', '先回房休息', '請教官指點'], effects: ['智力 +3\n心情 -1', '心情 +1', '學識點 +2\n荀彧好感 +6'],
            studentPaths: ['a'], studentShadow: 'b', picked: null, confirmLabel: '',
        };
        for (const [w, h] of [[812, 375], [718, 354]]) {
            const s = academyEventPageLayout(w, h, view as never);
            const buttons = s.items.flatMap((i) => (i.k === 'button' && i.name.startsWith('EventOpt') ? [i] : []));
            assert.equals(3, buttons.length, `${w}`);
            buttons.forEach((b, i) => {
                assert.isTrue(b.y >= 0 && b.y + b.h <= s.frame.h + 0.5 && b.h >= 44, `${w} 第 ${i} 顆 ${b.y}+${b.h}`);
                if (i) assert.isTrue(b.y >= buttons[i - 1].y + buttons[i - 1].h, `${w} 重疊`);
            });
            const texts = s.items.flatMap((i) => (i.k === 'text' ? [i.text] : [])).join('|');
            for (const word of ['智力 +3、心情 -1', '心情 +1', '荀彧好感 +6']) assert.isTrue(texts.includes(word), `${w} 缺 ${word}`);
        }
    });

    suite.test('好感對象是學生本人：寫「教官好感」', () => {
        const event = { id: 'x' } as never;
        const option = { statDelta: {}, mentorBondDelta: { zhao_yun: 6 } } as never;
        const snap = { interruptOptions: [], childId: 'zhao-yun' };
        assert.equals('教官好感 +6', schoolOptionEffect(event, option, snap, (k: string) => k));
        assert.isTrue(!schoolOptionEffect(event, option, { ...snap, childId: 'liu-bei' }, (k: string) => k).startsWith('教官好感'));
    });

    return suite;
}
