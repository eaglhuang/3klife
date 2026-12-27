/**
 * 第一年進大廳連跳上限：六個最糟時點用名額表模擬數視窗（依 LobbyScene 呼叫順序；不含實機畫面）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { LOBBY_AUTO_POPUP_MAX, LobbyAutoPopupBudget } from '../assets/scripts/core/systems/LobbyAutoPopupBudget';
import { EVENT_MODAL_STALL_MS, EventModalCoordinator } from '../assets/scripts/core/systems/EventModalCoordinator';
import { youthMeetScreen } from '../assets/scripts/ui/coreux/YouthMeetLayout';

/** [key, 一定要出] */
type Ask = readonly [string, boolean?];

function run(asks: readonly Ask[], on = true): string[] {
    const budget = new LobbyAutoPopupBudget();
    budget.begin(() => on);
    return asks.filter(([key, must]) => (must ? (budget.force(key), true) : budget.take(key))).map(([key]) => key);
}

const MOMENTS: Record<string, readonly Ask[]> = {
    opening: [['dailyJade'], ['dailySupply'], ['fun']],
    springToSummer: [['youthMeets', true], ['story:a', true], ['seasonIncome'], ['spring'], ['fun']],
    turbanWin: [['prisoner', true], ['epiphany', true], ['amiLetters'], ['turban'], ['fun'], ['dailyJade']],
    reload: [['dailyJade'], ['loginMakeup'], ['dailySupply'], ['daily'], ['chronicle'], ['story:a'], ['fun']],
    yearTurn: [['yearEnd', true], ['lordVisit', true], ['seasonEvent', true], ['yearReport', true]],
    raidWin: [['prisoner', true], ['epiphany', true], ['story:zumao'], ['fun']],
};

export function createFirstYearPopupQueueSuite(): TestSuite {
    const suite = new TestSuite('FirstYearPopupQueue (第一年連跳上限)');

    for (const name of Object.keys(MOMENTS)) {
        suite.test(`${name}：非必要的窗不超過名額`, () => {
            const asks = MOMENTS[name];
            const shown = run(asks);
            const musts = asks.filter(([, must]) => must).length;
            assert.equals(shown.length <= Math.max(LOBBY_AUTO_POPUP_MAX, musts), true);
        });
    }

    suite.test('沒開上限時照舊全出；同一個 key 只算一次', () => {
        assert.equals(run(MOMENTS.reload, false).length, MOMENTS.reload.length);
        assert.equals(run([['daily'], ['daily'], ['story:a'], ['fun']]).join(), 'daily,daily,story:a');
    });

    suite.test('排在別的窗後面的彈窗，算在場就不會被逾時收掉', () => {
        let cancelled = 0;
        const queue = new EventModalCoordinator<number>({
            jobFor: () => ({ present: () => new Promise<void>(() => undefined), isShowing: () => true, cancel: () => { cancelled++; } }),
        });
        void queue.enqueue('story-card', 1, 1);
        queue.tick(0);
        queue.tick(EVENT_MODAL_STALL_MS * 3);
        assert.equals(cancelled, 0);
        const source = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/coreux/AmiLetterBag.ts'), 'utf8');
        assert.equals(source.includes('!screen.active && screen.parent?.activeInHierarchy === true'), true);
    });

    suite.test('春末合併頁：六人都畫出來、不超出畫面、只有一顆鈕', () => {
        const people = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, name: id }));
        for (const [w, h] of [[1280, 720], [390, 844], [667, 375], [360, 800]]) {
            const { frame, items } = youthMeetScreen(w, h, { title: 't', people, note: 'n', okLabel: 'ok' });
            const boxes = items.filter((d) => d.k === 'head' || d.k === 'button') as Array<{ k: string; x: number; y: number; w: number; h: number }>;
            assert.equals(boxes.filter((d) => d.k === 'head').length, 6);
            assert.equals(boxes.filter((d) => d.k === 'button').length, 1);
            assert.equals(boxes.every((d) => d.w > 0 && d.x >= 0 && d.y >= 0 && d.x + d.w <= frame.w && d.y + d.h <= frame.h), true);
            const button = boxes.find((d) => d.k === 'button')!;
            assert.equals(boxes.filter((d) => d.k === 'head').every((d) => d.y + d.h <= button.y), true);
        }
    });

    return suite;
}
