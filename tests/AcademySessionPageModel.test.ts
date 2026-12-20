/**
 * AcademySessionPageModel.test.ts — 學府修業主畫面：週狀態、標題與譯文備援、按鈕可用狀態。
 */
import { assert, TestSuite } from './TestRunner';
import { academySessionPageView, sessionText, sessionWeekStates, type AcademySessionInput } from '../assets/scripts/ui/coreux/AcademySessionPageModel';

const BASE: AcademySessionInput = {
    seasonNo: 1,
    currentWeek: 2,
    mentorName: '郭嘉',
    dialogue: '今天的棋要慢慢下。',
    canTrain: true,
    canRest: true,
};
/** 沒有譯文：全部走中文備援 */
const NO_I18N = () => undefined;

export function createAcademySessionPageModelSuite(): TestSuite {
    const suite = new TestSuite('AcademySessionPageModel (學府修業主畫面)');

    suite.test('四週格：本週之前已完成、本週、之後未到', () => {
        assert.equals(sessionWeekStates(2).join('|'), 'done|current|todo|todo');
        assert.equals(sessionWeekStates(1).join('|'), 'current|todo|todo|todo');
        assert.equals(sessionWeekStates(4).join('|'), 'done|done|done|current');
    });

    suite.test('週數超出範圍會夾回 1～4', () => {
        assert.equals(sessionWeekStates(0).join('|'), 'current|todo|todo|todo');
        assert.equals(sessionWeekStates(9).join('|'), 'done|done|done|current');
    });

    suite.test('標題與教官名走譯文備援，帶入季數與名字', () => {
        const view = academySessionPageView(BASE, NO_I18N);
        assert.equals(view.title, '學府修業・第 1 季');
        assert.equals(view.speakerLabel, '教官：郭嘉');
        assert.equals(view.weeks[1].label, '第 2 週');
        assert.equals(view.weeks[1].stateLabel, '本週');
        assert.equals(view.weeks[0].stateLabel, '已完成');
    });

    suite.test('沒有教官時顯示無教官', () => {
        const view = academySessionPageView({ ...BASE, mentorName: null }, NO_I18N);
        assert.equals(view.speakerLabel, '無教官');
    });

    suite.test('譯文有值時優先用譯文（依 ID 查）', () => {
        const lookup = (key: string) => (key === 'ui.academy.session.btn_train' ? 'Train' : undefined);
        const view = academySessionPageView(BASE, lookup);
        assert.equals(view.train.label, 'Train');
        assert.equals(view.rest.label, '休息');
    });

    suite.test('修習或休息不可用時按鈕停用；暫離一律可按', () => {
        const view = academySessionPageView({ ...BASE, canTrain: false, canRest: false }, NO_I18N);
        assert.isFalse(view.train.enabled);
        assert.isFalse(view.rest.enabled);
        assert.isTrue(view.leave.enabled);
        assert.equals(view.leave.label, '暫離（進度保留）');
    });

    suite.test('sessionText：缺參數時保留佔位符', () => {
        assert.equals(sessionText(NO_I18N, 'x', '第 {0} 季, {1}', 3), '第 3 季, {1}');
    });

    return suite;
}
