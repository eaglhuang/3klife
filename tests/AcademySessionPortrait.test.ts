/**
 * AcademySessionPortrait.test.ts — 學府上課直屏（coreux）：直式排法不出框、橫式不變、快照換畫面輸入。
 */
import { assert, TestSuite } from './TestRunner';
import { academySessionPageView, academySessionInputOf, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';
import { academySessionScreen } from '../assets/scripts/ui/coreux/AcademySessionLayout';
import type { UxButton, UxItem } from '../assets/scripts/ui/coreux/UxDraw';

const BASE: AcademySessionInput = {
    seasonNo: 1,
    currentWeek: 2,
    mentorName: '郭嘉',
    dialogue: '今天的棋要慢慢下。',
    canTrain: true,
    canRest: true,
};
const NO_I18N = () => undefined;

function buttons(items: UxItem[]): UxButton[] {
    return items.filter((it): it is UxButton => it.k === 'button');
}

export function createAcademySessionPortraitSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionPortrait (學府上課直屏)');

    suite.test('直式（390×844）：三顆按鈕與四週格都落在畫面內', () => {
        const view = academySessionPageView(BASE, NO_I18N);
        const screen = academySessionScreen(390, 844, view);
        assert.isTrue(screen.frame.portrait);
        const btns = buttons(screen.items);
        assert.equals(btns.length, 3);
        for (const b of btns) {
            assert.isTrue(b.x >= 0 && b.y >= 0, `${b.name} 起點不可為負`);
            assert.isTrue(b.x + b.w <= screen.frame.w + 0.5, `${b.name} 超出寬度`);
            assert.isTrue(b.y + b.h <= screen.frame.h + 0.5, `${b.name} 超出高度`);
        }
    });

    suite.test('直式：按鈕由上而下排在對話框之後，休息／修習／暫離同一列', () => {
        const view = academySessionPageView(BASE, NO_I18N);
        const btns = buttons(academySessionScreen(390, 844, view).items);
        const rowY = btns.map((b) => b.y);
        assert.isTrue(rowY.every((y) => y === rowY[0]), '三顆按鈕應同一列');
        assert.isTrue(btns[0].x < btns[1].x && btns[1].x < btns[2].x, '由左到右：休息、修習、暫離');
    });

    suite.test('橫式（1920×1080）：仍是橫式排法，三顆按鈕具名不變', () => {
        const view = academySessionPageView(BASE, NO_I18N);
        const screen = academySessionScreen(1920, 1080, view);
        assert.isFalse(screen.frame.portrait);
        const names = buttons(screen.items).map((b) => b.name).join('|');
        assert.equals(names, 'SessionRest|SessionTrain|SessionLeave');
    });

    suite.test('快照為 null 時給安全預設（不可修習、不可休息）', () => {
        const input = academySessionInputOf(null);
        assert.equals(input.seasonNo, 1);
        assert.equals(input.currentWeek, 1);
        assert.isTrue(input.mentorName === null);
        assert.equals(input.dialogue, '');
        assert.isFalse(input.canTrain);
        assert.isFalse(input.canRest);
    });

    suite.test('快照換畫面輸入：欄位原樣帶入，台詞走 dialogue', () => {
        const input = academySessionInputOf({
            seasonNo: 2, currentWeek: 3, mentorName: '荀彧', lineText: '慢慢來。', canTrain: false, canRest: true,
        });
        assert.equals(input.seasonNo, 2);
        assert.equals(input.currentWeek, 3);
        assert.equals(input.mentorName, '荀彧');
        assert.equals(input.dialogue, '慢慢來。');
        assert.isFalse(input.canTrain);
        assert.isTrue(input.canRest);
    });

    return suite;
}
