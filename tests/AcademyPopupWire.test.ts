/**
 * AcademyPopupWire — 學府事件三選項彈窗與期中畫面的接線決策（PROG-2-12595 卡 B）
 *
 * 涵蓋：旗標預設關閉時所有打斷點都走原打斷彈窗、旗標開啟只接季事件與期中、
 * 選項鈕索引換回 interruptOptions 的 id 且越界不結算、季事件彈窗的版面節點、
 * 三選項資料走三鈕列、期中畫面的已選框與確認鈕啟用條件。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    ACADEMY_EVENT_POPUP_ENABLED,
    ACADEMY_MIDTERM_SCREEN_ENABLED,
    ACADEMY_POPUP_DEFAULT_FLAGS,
    academyEventPickOption,
    academyEventPopupView,
    academyEventPopupViewFromData,
    academyMidtermPopupView,
    academyPopupKind,
} from '../assets/scripts/ui/core/AcademyPopupWire';
import type { AcademyEventData } from '../assets/scripts/ui/core/AcademyEventView';
import { ACADEMY_GROWTH_RULES } from '../assets/scripts/core/systems/nurture/AcademyGrowthRules';
import type { AcademyInterruptKind, AcademyStats } from '../assets/scripts/core/systems/nurture/AcademyTypes';

const identity = (key: string): string => key;
const ON = { event: true, midterm: true };
const KINDS: readonly AcademyInterruptKind[] = ['MIDTERM', 'COMING_OF_AGE', 'RESONANCE', 'GRADUATION', 'SEASON_EVENT', 'SCHOOL_EVENT', 'GAMBLE_EVENT'];

function threeOptionEvent(): AcademyEventData {
    return {
        source: 'season',
        id: 'TEST_TRIO',
        title: '測試三選項',
        description: '測試用描述',
        options: [
            { id: 'A', label: 'a', statDelta: { str: 2 } },
            { id: 'B', label: 'b', moodDelta: -3 },
            { id: 'C', label: 'c', energyDelta: 1 },
        ],
    };
}

export function createAcademyPopupWireSuite(): TestSuite {
    const suite = new TestSuite('AcademyPopupWire');

    suite.test('旗標預設關閉：所有打斷點都走原打斷彈窗', () => {
        assert.isFalse(ACADEMY_EVENT_POPUP_ENABLED);
        assert.isFalse(ACADEMY_MIDTERM_SCREEN_ENABLED);
        for (const kind of KINDS) assert.equals('interrupt', academyPopupKind(kind, ACADEMY_POPUP_DEFAULT_FLAGS));
        assert.equals('interrupt', academyPopupKind(null, ACADEMY_POPUP_DEFAULT_FLAGS));
    });

    suite.test('旗標開啟：只有季事件走事件彈窗、期中走期中畫面，其餘不動', () => {
        assert.equals('event', academyPopupKind('SEASON_EVENT', ON));
        assert.equals('midterm', academyPopupKind('MIDTERM', ON));
        for (const kind of ['COMING_OF_AGE', 'RESONANCE', 'GRADUATION', 'SCHOOL_EVENT', 'GAMBLE_EVENT'] as const) {
            assert.equals('interrupt', academyPopupKind(kind, ON));
        }
    });

    suite.test('只開事件旗標時，期中仍走原打斷彈窗（兩個旗標互不影響）', () => {
        assert.equals('event', academyPopupKind('SEASON_EVENT', { event: true, midterm: false }));
        assert.equals('interrupt', academyPopupKind('MIDTERM', { event: true, midterm: false }));
        assert.equals('interrupt', academyPopupKind('SEASON_EVENT', { event: false, midterm: true }));
    });

    suite.test('選項鈕索引換回 interruptOptions 的 id；越界、負數、非整數回 null', () => {
        const options = ['A', 'B'];
        assert.equals('A', academyEventPickOption(options, 0));
        assert.equals('B', academyEventPickOption(options, 1));
        assert.equals(null, academyEventPickOption(options, 2));
        assert.equals(null, academyEventPickOption(options, -1));
        assert.equals(null, academyEventPickOption(options, 0.5));
        assert.equals(null, academyEventPickOption([], 0));
    });

    suite.test('季事件彈窗：依 snapshot 組出版面，雙選項走置中的 eventDuo 列', () => {
        const pool = ACADEMY_GROWTH_RULES.seasonEvent.pool;
        const view = academyEventPopupView({
            currentTurn: 1,
            seasonEventPending: pool[0].id,
            interruptOptions: pool[0].options.map((o) => o.id),
        }, identity, '測試學子');
        assert.isTrue(view !== null);
        if (!view) return;
        assert.isTrue(view.actives.eventDuo0);
        assert.isTrue(view.actives.eventDuo1);
        assert.isFalse(view.actives.eventTrio0);
        assert.isFalse(view.actives.eventTrio2);
        assert.isTrue(view.enabled.eventDuo0);
        assert.equals('測試學子', view.texts.eventPortraitName);
    });

    suite.test('季事件彈窗：查無季事件資料回 null，呼叫端退回原打斷彈窗', () => {
        const view = academyEventPopupView({ currentTurn: 1, seasonEventPending: 'NO_SUCH_EVENT', interruptOptions: [] }, identity);
        assert.equals(null, view);
    });

    suite.test('季事件彈窗：「？」說明鈕常駐，面板依 helpOpen 展開並帶出 event 說明鍵', () => {
        const pool = ACADEMY_GROWTH_RULES.seasonEvent.pool;
        const snap = { currentTurn: 1, seasonEventPending: pool[0].id, interruptOptions: pool[0].options.map((o) => o.id) };
        const closed = academyEventPopupView(snap, identity, '', false);
        const open = academyEventPopupView(snap, identity, '', true);
        assert.isTrue(closed !== null && open !== null);
        if (!closed || !open) return;
        assert.isTrue(closed.actives.eventHelpBtn);
        assert.isFalse(closed.actives.eventHelpPanel);
        assert.isTrue(open.actives.eventHelpPanel);
        assert.equals('ui.academy.help.event.title', open.texts.eventHelpTitle);
        assert.equals('ui.academy.help.event.body', open.texts.eventHelpBody);
        assert.equals('?', open.texts.eventHelpBtnLabel);
    });

    suite.test('三選項資料走三鈕列，每鈕帶效果字；超過三個選項只取前三個', () => {
        const event = threeOptionEvent();
        const view = academyEventPopupViewFromData(event, 1, identity);
        assert.isTrue(view.actives.eventTrio0 && view.actives.eventTrio1 && view.actives.eventTrio2);
        assert.isFalse(view.actives.eventDuo0);
        assert.isTrue(view.texts.eventTrio0Effect.length > 0);
        assert.equals('a', view.texts.eventTrio0Label);

        const five = { ...event, options: [...event.options, { id: 'D', label: 'd' }, { id: 'E', label: 'e' }] };
        const capped = academyEventPopupViewFromData(five, 1, identity);
        assert.isTrue(capped.actives.eventTrio2);
        assert.equals('c', capped.texts.eventTrio2Label);
        assert.isFalse(capped.actives.eventTrio2 && capped.texts.eventTrio2Label === 'd');
    });

    suite.test('期中畫面：未選方針時確認鈕停用、無已選框；選中後啟用並標示已選', () => {
        const stats: AcademyStats = { str: 100, lea: 100, int: 100, pol: 100, cha: 100 };
        const options = ['STRENGTH', 'BALANCE', 'NOURISH'];
        const none = academyMidtermPopupView({ currentTurn: 18, stats, interruptOptions: options }, identity, null);
        assert.isFalse(none.enabled.interruptConfirm);
        assert.isFalse(none.actives.midtermPicked0);

        const picked = academyMidtermPopupView({ currentTurn: 18, stats, interruptOptions: options }, identity, 'BALANCE');
        assert.isTrue(picked.enabled.interruptConfirm);
        assert.isTrue(picked.actives.midtermPicked1);
        assert.isFalse(picked.actives.midtermPicked0);
    });

    suite.test('期中畫面：已選的方針不在候選內時視同未選', () => {
        const stats: AcademyStats = { str: 0, lea: 0, int: 0, pol: 0, cha: 0 };
        const view = academyMidtermPopupView({ currentTurn: 18, stats, interruptOptions: ['STRENGTH'] }, identity, 'NOURISH');
        assert.isFalse(view.enabled.interruptConfirm);
    });

    suite.test('接線模組不含寫死的中文字（文字一律走 i18n 鍵，後備字在各 View 內）', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../assets/scripts/ui/core/AcademyPopupWire.ts'), 'utf8');
        const code = src.split('\n').filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*') && !line.trim().startsWith('/**')).join('\n');
        assert.isFalse(/[\u4e00-\u9fff]/.test(code));
    });

    return suite;
}
