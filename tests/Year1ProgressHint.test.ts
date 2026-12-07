/**
 * Year1ProgressHint.test.ts
 *
 * 新手首年進度提示與上鎖原因（PROG-2-11021）鎖住：
 *  1. 進度步數由既有首年目標視圖推導（不另存狀態）：第 1 步起算、全完成為 done、衝刺結算後為 wrapup、非第 1 年隱藏。
 *  2. 下一步名稱鍵與導向來自目標資料。
 *  3. 上鎖原因回傳 i18n 鍵與參數；沒鎖回 null；有經驗資料時用長版。
 *  4. 新增的提示鍵與上鎖鍵在四語系都存在，且佔位符數量一致。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { buildYear1GoalsView, createEmptyYear1GoalsState, getYear1GoalTable, type Year1GoalsState } from '../assets/scripts/core/systems/Year1Goals';
import { buildYear1ProgressHint, buildLockReason, buildYear1StripWire, lockReasonText } from '../assets/scripts/core/systems/Year1ProgressHint';

const ROOT = path.join(__dirname, '..');
const LANGS = ['zh-TW', 'zh-CN', 'en', 'ja'];
const NEW_KEYS = ['year1.hint.step', 'year1.hint.done', 'year1.hint.wrapup', 'lobby.lock.reason', 'lobby.lock.reason_exp'];

function placeholderCount(text: string): number {
    return (text.match(/\{\d+\}/g) ?? []).length;
}

export function createYear1ProgressHintSuite(): TestSuite {
    const suite = new TestSuite('Year1ProgressHint (新手首年進度提示與上鎖原因 PROG-2-11021)');
    const table = getYear1GoalTable();

    suite.test('開局 0 完成：第 1 步、下一步為第一項目標與其導向', () => {
        const view = buildYear1GoalsView(table, createEmptyYear1GoalsState(), table.year);
        const hint = buildYear1ProgressHint(table, view);
        assert.equals(hint.key, 'year1.hint.step');
        assert.equals(hint.step, 1);
        assert.equals(hint.total, table.goals.length);
        assert.equals(hint.nextNameKey, table.goals[0].nameKey);
        assert.equals(hint.nextAction, table.goals[0].nextAction ?? null);
    });

    suite.test('完成一項後推進到第 2 步，下一步為第二項目標', () => {
        const state: Year1GoalsState = { ...createEmptyYear1GoalsState(), completed: [table.goals[0].id] };
        const hint = buildYear1ProgressHint(table, buildYear1GoalsView(table, state, table.year));
        assert.equals(hint.step, 2);
        assert.equals(hint.nextNameKey, table.goals[1].nameKey);
    });

    suite.test('全部完成為 done，步數等於總數、無下一步', () => {
        const state: Year1GoalsState = { ...createEmptyYear1GoalsState(), completed: table.goals.map((g) => g.id) };
        const hint = buildYear1ProgressHint(table, buildYear1GoalsView(table, state, table.year));
        assert.equals(hint.key, 'year1.hint.done');
        assert.equals(hint.step, table.goals.length);
        assert.equals(hint.nextNameKey, null);
    });

    suite.test('衝刺結算沒進前三：除年末榜單外都完成，為 wrapup 而非卡在下一步', () => {
        const yearEnd = table.goals.find((g) => g.trigger.type === 'year-end-rank');
        if (!yearEnd) throw new Error('year1-goals.json 缺少 year-end-rank 目標');
        const state: Year1GoalsState = {
            ...createEmptyYear1GoalsState(),
            completed: table.goals.filter((g) => g.id !== yearEnd.id).map((g) => g.id),
            sprintRank: 4,
        };
        const hint = buildYear1ProgressHint(table, buildYear1GoalsView(table, state, table.year));
        assert.equals(hint.key, 'year1.hint.wrapup');
        assert.equals(hint.nextNameKey, null);
    });

    suite.test('非第 1 年隱藏提示', () => {
        const view = buildYear1GoalsView(table, createEmptyYear1GoalsState(), table.year + 1);
        const hint = buildYear1ProgressHint(table, view);
        assert.equals(hint.key, 'year1.hint.hidden');
        assert.equals(hint.step, 0);
    });

    suite.test('未上鎖回 key=null，不需要原因文字', () => {
        const reason = buildLockReason('招賢館', { locked: false, requiredTier: 0, requiredTitle: '' });
        assert.equals(reason.key, null);
        assert.equals(reason.params.length, 0);
    });

    suite.test('上鎖（無經驗資料）用短版：功能名稱與需要的官職', () => {
        const reason = buildLockReason('招賢館', { locked: true, requiredTier: 2, requiredTitle: '郡守' });
        assert.equals(reason.key, 'lobby.lock.reason');
        assert.equals(reason.params[0], '招賢館');
        assert.equals(reason.params[1], '郡守');
    });

    suite.test('接線：第 N 步帶 步數／總數／下一步名稱與導向；隱藏時不顯示', () => {
        const view = buildYear1GoalsView(table, createEmptyYear1GoalsState(), table.year);
        const wire = buildYear1StripWire(buildYear1ProgressHint(table, view), '名A');
        assert.equals(wire.textKey, 'year1.hint.step');
        assert.equals(wire.textParams[0], 1);
        assert.equals(wire.textParams[1], table.goals.length);
        assert.equals(wire.textParams[2], '名A');
        assert.equals(wire.action, table.goals[0].nextAction ?? null);

        const hidden = buildYear1StripWire(buildYear1ProgressHint(table, buildYear1GoalsView(table, createEmptyYear1GoalsState(), table.year + 1)), '');
        assert.equals(hidden.textKey, null);
    });

    suite.test('接線：完成與結算後不導向，只顯示 done／wrapup', () => {
        const done: Year1GoalsState = { ...createEmptyYear1GoalsState(), completed: table.goals.map((g) => g.id) };
        const wire = buildYear1StripWire(buildYear1ProgressHint(table, buildYear1GoalsView(table, done, table.year)), '');
        assert.equals(wire.textKey, 'year1.hint.done');
        assert.equals(wire.textParams.length, 0);
        assert.equals(wire.action, null);
    });

    suite.test('上鎖原因組字：沒鎖回 null；有鎖把參數轉字串後交給 t', () => {
        assert.equals(lockReasonText(buildLockReason('招賢館', { locked: false, requiredTier: 0, requiredTitle: '' }), (k) => k), null);
        const text = lockReasonText(buildLockReason('招賢館', { locked: true, requiredTier: 2, requiredTitle: '郡守' }), (key, ...args) => `${key}|${args.join(',')}`);
        assert.equals(text, 'lobby.lock.reason|招賢館,郡守');
    });

    suite.test('四語系含新提示鍵，且佔位符數量與 zh-TW 一致', () => {
        const dicts = LANGS.map((lang) => ({
            lang,
            data: JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/i18n', `${lang}.json`), 'utf8')) as Record<string, string>,
        }));
        const base = dicts[0].data;
        for (const key of NEW_KEYS) {
            assert.isTrue(typeof base[key] === 'string' && base[key].length > 0, `zh-TW 缺少 ${key}`);
            for (const { lang, data } of dicts) {
                assert.isTrue(typeof data[key] === 'string' && data[key].length > 0, `${lang} 缺少 ${key}`);
                assert.equals(placeholderCount(data[key]), placeholderCount(base[key]), `${lang} ${key} 佔位符數量不一致`);
            }
            assert.isFalse(/AI|系統/.test(base[key]), `zh-TW ${key} 不可出現「AI」「系統」`);
        }
    });

    return suite;
}
