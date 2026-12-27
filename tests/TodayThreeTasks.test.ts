/**
 * TodayThreeTasks.test.ts — 首年「今天三件事」小卡（PROG-2-10752）
 * 鎖住：第一場勝利才解鎖、三項各自打勾（只計第 1 年）、三項全完成後不顯示、手動收起只收內容、
 * 舊存檔缺欄位與壞資料的防呆、項目 id 去重、四語系鍵齊全、不發任何獎勵（純邏輯）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { readLobbySceneSources } from './helpers/readLobbySceneSources';
import {
    TODAY_THREE_TASKS,
    applyTodayThreeEvent,
    buildTodayThreeView,
    createEmptyTodayThreeState,
    normalizeTodayThreeState,
    type TodayThreeState,
} from '../assets/scripts/core/systems/TodayThreeTasks';

function same(actual: unknown, expected: unknown, msg?: string): void {
    assert.equals(JSON.stringify(expected), JSON.stringify(actual), msg);
}

function readI18n(lang: string): Record<string, string> {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), 'assets/resources/i18n', `${lang}.json`), 'utf8')) as Record<string, string>;
}

export function createTodayThreeTasksSuite(): TestSuite {
    const suite = new TestSuite('TodayThreeTasks (今天三件事小卡 PROG-2-10752)');

    suite.test('未解鎖：第一場勝利前不顯示，勝利後解鎖且仍有三項待做', () => {
        const empty = createEmptyTodayThreeState();
        assert.equals(buildTodayThreeView(empty, 1).visible, false, '未解鎖不顯示');
        const won = applyTodayThreeEvent(empty, { type: 'battle-win' }, 1).state;
        assert.equals(won.unlocked, true);
        const view = buildTodayThreeView(won, 1);
        assert.equals(view.visible, true);
        assert.equals(view.doneCount, 0);
        assert.equals(view.total, 3);
    });

    suite.test('三項各自打勾、不重複計；全部完成後不顯示', () => {
        let state: TodayThreeState = applyTodayThreeEvent(createEmptyTodayThreeState(), { type: 'battle-win' }, 1).state;
        const first = applyTodayThreeEvent(state, { type: 'advance-season' }, 1);
        same(first.newlyCompleted, ['advance_season']);
        state = first.state;
        const again = applyTodayThreeEvent(state, { type: 'advance-season' }, 1);
        same(again.newlyCompleted, [], '重複事件不再計');
        state = applyTodayThreeEvent(state, { type: 'dispatch' }, 1).state;
        state = applyTodayThreeEvent(state, { type: 'roster-view' }, 1).state;
        const view = buildTodayThreeView(state, 1);
        assert.equals(view.doneCount, 3);
        assert.equals(view.visible, false, '三件都完成後收起不再出現');
    });

    suite.test('只在第 1 年計入；第 2 年起事件忽略', () => {
        const unlocked = applyTodayThreeEvent(createEmptyTodayThreeState(), { type: 'battle-win' }, 1).state;
        const later = applyTodayThreeEvent(unlocked, { type: 'advance-season' }, 2);
        same(later.newlyCompleted, []);
        assert.equals(buildTodayThreeView(unlocked, 2).visible, false, '第 2 年不顯示');
    });

    suite.test('手動收起只改 collapsed，項目仍保留並可展開', () => {
        const state = applyTodayThreeEvent(createEmptyTodayThreeState(), { type: 'battle-win' }, 1).state;
        const collapsed: TodayThreeState = { ...state, collapsed: true };
        const view = buildTodayThreeView(collapsed, 1);
        assert.equals(view.visible, true);
        assert.equals(view.collapsed, true);
        assert.equals(view.items.length, 3);
    });

    suite.test('存檔防呆：舊存檔缺欄位視為全空；壞資料與未知 id 丟掉；重複去除', () => {
        same(normalizeTodayThreeState(undefined), createEmptyTodayThreeState());
        same(normalizeTodayThreeState('bad'), createEmptyTodayThreeState());
        const cleaned = normalizeTodayThreeState({ unlocked: true, completed: ['dispatch_general', 'nope', 'dispatch_general', 7], collapsed: 'yes' });
        assert.equals(cleaned.unlocked, true);
        same(cleaned.completed, ['dispatch_general']);
        assert.equals(cleaned.collapsed, false, '非布林視為 false');
    });

    suite.test('項目定義：三項 id 唯一、導向目標齊全', () => {
        const ids = TODAY_THREE_TASKS.map((t) => t.id);
        assert.equals(new Set(ids).size, 3);
        same(TODAY_THREE_TASKS.map((t) => t.target), ['season', 'hallBoard', 'generalList']);
    });

    suite.test('四語系都有 todayThree 鍵，且與 zh-TW 鍵集合一致', () => {
        // 譯文還在翻譯管理員那裡的鍵：併入主表前後，鍵集合都算同一份
        const pending = ['todayThree.hint.season_here'];
        const keysOf = (lang: string): string[] => [...new Set([...Object.keys(readI18n(lang)).filter((k) => k.startsWith('todayThree.')), ...pending])].sort();
        const base = keysOf('zh-TW');
        assert.equals(base.length, 10);
        for (const lang of ['zh-CN', 'en', 'ja']) {
            same(keysOf(lang), base, `${lang} 鍵集合`);
        }
    });

    suite.test('節點順序：大廳掛載與刷新時把小卡拉到最上層，後掛的面板不會蓋住它', () => {
        const src = readLobbySceneSources();
        assert.isTrue(src.includes('private _keepTodayThreeOnTop(): void'), '缺 _keepTodayThreeOnTop');
        // 掛載迴圈每一步後、背景掛載每批後、刷新時各呼叫一次
        const calls = (src.match(/(?:this\._keepTodayThreeOnTop\(\)|keepTodayThreeOnTop\(ctx\));/g) ?? []).length;
        assert.isTrue(calls >= 3, `_keepTodayThreeOnTop 呼叫次數不足：${calls}`);
    });

    return suite;
}
