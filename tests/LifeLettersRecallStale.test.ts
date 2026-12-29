/**
 * 書信「回憶」：舊的回覆請求晚回來時，不可再關頁、不可清掉新開頁的參照。
 * 用假頁（不跑真引擎）：只替換按鈕、文字與銷毀，走真的 replyRow / send / close。
 */
import { TestSuite, assert } from './TestRunner';

/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/no-explicit-any */

export function createLifeLettersRecallStaleSuite(): TestSuite {
    const suite = new TestSuite('書信回憶：舊請求回來不清掉新頁');

    /** 假頁：buttons 記下按鈕的點擊回呼；pending 是還沒回來的 answer */
    const makePage = (host: any): any => {
        const { LifeLettersPage } = require('../assets/scripts/ui/life/cocos/LifeLettersPage');
        const page: any = Object.create(LifeLettersPage.prototype);
        page.host = host;
        page.busy = false;
        page.notice = '';
        page.newer = [];
        page.picked = '';
        page.railPage = 0;
        page.closed = false;
        page.buttons = new Map<string, () => void>();
        page.button = (name: string, _t: string, _x: number, _y: number, _w: number, _h: number, _p: boolean, onTap: () => void) => {
            page.buttons.set(name, onTap);
        };
        page.text = () => undefined;
        page.zh = (key: string) => key;
        page.destroyPage = () => { page.destroyed = true; };
        return page;
    };

    const bubble = { id: 'b1', ref: null, speakerId: 'zhao-yun', text: 'x', season: 1, request: undefined, replied: undefined };

    /** 場景：只留一個 letters 參照；onClose 照場景原本的寫法，無條件清空 */
    const scene = () => {
        const holder: { letters: any; meets: string[] } = { letters: null, meets: [] };
        const host = {
            replies: new Map<string, string>(),
            onClose: () => { holder.letters = null; },
            meet: (id: string) => { holder.meets.push(id); },
            answer: () => new Promise<any>((resolve) => { host.resolveAnswer = resolve; }),
            resolveAnswer: null as null | ((v: any) => void),
        };
        return { holder, host };
    };

    suite.test('回憶未回來前按返回、再開新頁；舊請求回來後，新頁的參照還在', () => {
        const { holder, host } = scene();
        const pageA = makePage(host);
        holder.letters = pageA;
        pageA.replyRow(0, null, bubble, 0, 0, 300, 20, 20, 40);
        pageA.buttons.get('Reply_0_recall')!();
        assert.isTrue(!!host.resolveAnswer, '按回憶後應送出請求');
        pageA.close();
        assert.isTrue(holder.letters === null,'返回應清掉舊頁參照');
        const pageB = makePage(host);
        holder.letters = pageB;
        host.resolveAnswer!({ ok: true });
        return Promise.resolve().then(() => Promise.resolve()).then(() => {
            assert.isTrue(holder.letters === pageB, '舊請求晚回來不應清掉新開頁的參照');
            assert.equals(0, holder.meets.length, '舊頁已關，不應再帶玩家去會面');
        });
    });

    suite.test('回憶正常回來（頁還開著）：關頁、清參照、去會面各一次', () => {
        const { holder, host } = scene();
        const page = makePage(host);
        holder.letters = page;
        page.replyRow(0, null, bubble, 0, 0, 300, 20, 20, 40);
        page.buttons.get('Reply_0_recall')!();
        host.resolveAnswer!({ ok: true });
        return Promise.resolve().then(() => Promise.resolve()).then(() => {
            assert.isTrue(holder.letters === null,'頁還開著時回來，應關頁並清參照');
            assert.equals(1, holder.meets.length, '應去會面一次');
            assert.equals('zhao-yun', holder.meets[0]);
        });
    });

    return suite;
}
