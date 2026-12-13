/**
 * Year1NewbieGap.test.ts — 12/08 新手前 20 分鐘缺口（第 8 題）
 * 鎖住：首年目標六項的「前往」都能在官職階位 1 進入、未結算開局顯示 0/6、
 * 第一次發薪說明只出一次、四語系分檔含新字串且不出現「AI」「系統」字眼。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { lobbyActionLock } from '../assets/scripts/core/systems/OfficerFeatureUnlocks';
import { buildYear1GoalsView, createEmptyYear1GoalsState, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';
import { FIRST_PAYROLL_HINT_KEY, shouldShowFirstPayrollHint } from '../assets/scripts/core/economy/FirstPayrollHint';
import type { SeasonPayrollReport } from '../assets/scripts/core/economy/SeasonPayrollRule';

function readRepo(rel: string): string {
    return fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
}

export function createYear1NewbieGapSuite(): TestSuite {
    const suite = new TestSuite('Year1NewbieGap (新手前 20 分鐘缺口 12/08)');

    suite.test('六個目標的「前往」在官職階位 1 全部可進入（對照 officer-feature-unlocks）', () => {
        const table = getYear1GoalTable();
        for (const goal of table.goals) {
            if (!goal.nextAction) continue;
            const lock = lobbyActionLock(goal.nextAction, 1);
            assert.isTrue(!lock.locked, `目標 ${goal.id} 的前往 ${goal.nextAction} 在階位 1 仍上鎖`);
        }
    });

    suite.test('目標②「前往」導向轉蛋（不再指向上鎖的招賢館）', () => {
        const goal = getYear1GoalTable().goals.find((g) => g.id === 'y1_first_recruit');
        assert.equals('gacha', goal?.nextAction ?? '');
    });

    suite.test('目標⑥文案與前往一致：指向武將名冊，動作文案換成名冊版', () => {
        const goal = getYear1GoalTable().goals.find((g) => g.id === 'y1_top3_sprint');
        assert.equals('generalList', goal?.nextAction ?? '');
        assert.equals('year1.goal.top3_sprint.action_roster', goal?.actionKey ?? '');
    });

    suite.test('開局未結算：顯示首年目標 0/6，且新手滿貫未達成', () => {
        const table = getYear1GoalTable();
        const state = createEmptyYear1GoalsState();
        const view = buildYear1GoalsView(table, state, table.year);
        assert.isTrue(view.visible, '首年應可見');
        assert.equals(0, view.completedCount);
        assert.equals(6, view.total);
        assert.isTrue(!view.grandSlam);
        const controller = new Year1GoalsController({
            session: {
                year1Goals: state,
                currentYear: table.year,
                markYear1GoalClaimed: async () => undefined,
                excludeFromYearSilverIncome: () => undefined,
            },
            claim: async () => ({ ok: false, replayed: false, silver: 0 }),
            t: (key: string, ...args: string[]) => (args.length ? `${key}:${args.join('/')}` : key),
            toast: () => undefined,
        });
        assert.equals('year1.panel.progress:0/6', controller.getView().progressText);
    });

    suite.test('第一次發薪說明只出一次：沒有報告不出，第一次有報告出，已出過就不再出', () => {
        const report = { season: 1, taxGold: 0, paidGold: 0, paidGrain: 0, treasuryGold: 0, foodLeft: 0, unpaid: [], warnedNames: [], departedNames: [] } as SeasonPayrollReport;
        assert.isTrue(!shouldShowFirstPayrollHint(null, false));
        assert.isTrue(shouldShowFirstPayrollHint(report, false));
        assert.isTrue(!shouldShowFirstPayrollHint(report, true));
    });

    suite.test('分檔 T08 四語系都有說明與前往文案，且不含「AI」「系統」字眼', () => {
        const keys = [FIRST_PAYROLL_HINT_KEY, 'year1.goal.top3_sprint.action_roster'];
        for (const locale of ['zh-TW', 'zh-CN', 'en', 'ja']) {
            const dict = JSON.parse(readRepo(`assets/resources/i18n/parts/T08.${locale}.json`)) as Record<string, string>;
            for (const key of keys) {
                assert.isTrue(typeof dict[key] === 'string' && dict[key].length > 0, `${locale} 缺 ${key}`);
                assert.isTrue(!/AI|系統|System/.test(dict[key]), `${locale} ${key} 含禁用字眼`);
            }
        }
    });

    return suite;
}
