/**
 * Year1I18nFallback.test.ts — 重新整理回大廳時首年目標條不顯示鍵名（PROG-2-12334）
 *
 * 鎖住：語系字串未載完（t 回傳 key）→ 先顯示中文預設；載完後同一個控制器再取一次就是翻譯字串。
 */
import { assert, TestSuite } from './TestRunner';
import { withYear1ZhFallback, YEAR1_ZH_DEFAULTS } from '../assets/scripts/core/systems/Year1I18nFallback';
import { createEmptyYear1GoalsState, getYear1GoalTable } from '../assets/scripts/core/systems/Year1Goals';
import { Year1GoalsController } from '../assets/scripts/ui/core/Year1GoalsController';

/** 模擬 I18nSystem.t：表裡沒有就回傳 key；佔位符照填 */
const makeT = (table: Record<string, string>) => (key: string, ...args: string[]): string =>
    (table[key] ?? key).replace(/\{(\d+)\}/g, (m, i: string) => args[Number(i)] ?? m);

const controllerOf = (t: (key: string, ...args: string[]) => string) => {
    const table = getYear1GoalTable();
    return new Year1GoalsController({
        session: {
            year1Goals: createEmptyYear1GoalsState(),
            currentYear: table.year,
            markYear1GoalClaimed: async () => undefined,
            excludeFromYearSilverIncome: () => undefined,
        },
        claim: async () => ({ ok: false } as never),
        t,
        toast: () => undefined,
    });
};

export function createYear1I18nFallbackSuite(): TestSuite {
    const suite = new TestSuite('Year1I18nFallback (首年目標條未載完先中文 PROG-2-12334)');

    suite.test('字串未載完：t 回傳鍵名時改顯示中文預設並填入參數', () => {
        const t = withYear1ZhFallback(makeT({}));
        assert.equals('首年目標　第 3 步／共 6 步', t('year1.panel.step', '3', '6'));
        assert.equals('前往', t('year1.panel.go'));
        assert.equals('下一步：招募', t('year1.panel.next', '招募'));
    });

    suite.test('已載完：用翻譯字串，不被中文預設蓋掉', () => {
        const t = withYear1ZhFallback(makeT({ 'year1.panel.go': 'Go' }));
        assert.equals('Go', t('year1.panel.go'));
    });

    suite.test('不在預設表的鍵原樣回傳（不亂改別人的鍵）', () => {
        const t = withYear1ZhFallback(makeT({}));
        assert.equals('other.key', t('other.key'));
    });

    suite.test('未載完 → 先中文預設 → 載完後更新（同一個控制器）', () => {
        const strings: Record<string, string> = {};
        const controller = controllerOf(withYear1ZhFallback(makeT(strings)));
        const before = controller.getView();
        assert.isTrue(!/year1\./.test(before.progressText) && !/year1\./.test(before.hintText), `未載完不可顯示鍵名：${before.progressText} / ${before.hintText}`);
        assert.isTrue(before.progressText.startsWith('首年目標'), `應先顯示中文預設：${before.progressText}`);
        // 載完（模擬 onLocaleChanged 之後再取一次）
        strings['year1.panel.step'] = 'First-year goals {0}/{1}';
        const after = controller.getView();
        assert.isTrue(after.progressText.startsWith('First-year goals'), `載完應更新：${after.progressText}`);
    });

    suite.test('語系晚載入：進度、下一步、前往三個文字都在載完後更新', () => {
        const strings: Record<string, string> = {};
        const t = withYear1ZhFallback(makeT(strings));
        const controller = controllerOf(t);
        const read = () => ({ view: controller.getView(), go: t('year1.panel.go') });
        const before = read();
        assert.equals('前往', before.go);
        assert.isTrue(!/year1\./.test(before.view.progressText + before.view.hintText + before.go), '未載完不可有鍵名');
        strings['year1.panel.step'] = 'Goals {0}/{1}';
        strings['year1.panel.next'] = 'Next: {0}';
        strings['year1.panel.go'] = 'Go';
        const after = read();
        assert.isTrue(after.view.progressText.startsWith('Goals'), after.view.progressText);
        assert.isTrue(after.view.hintText.startsWith('Next:'), after.view.hintText);
        assert.equals('Go', after.go);
    });

    suite.test('中文預設與 zh-TW 總檔一致（避免兩邊改字漂移）', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const zh = require('../assets/resources/i18n/zh-TW.json') as Record<string, string>;
        // 已提申請、翻譯管理員還沒入檔的新鍵：與申請檔一致即可
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const pending = (require('../i18n-requests/PROG-2-12386-goal-card.json') as { requests: Array<{ key: string; zhTW: string }> }).requests;
        for (const key of Object.keys(YEAR1_ZH_DEFAULTS)) {
            assert.equals(zh[key] ?? pending.find((item) => item.key === key)?.zhTW, YEAR1_ZH_DEFAULTS[key], `${key} 預設與總檔不同`);
        }
    });

    return suite;
}
