// @spec-source → 因子解鎖系統.md (doc_spec_0013) §A；PROG-2-11327
/**
 * FactorInheritFeedback.test.ts — 第二代傳承因子回饋：資料整理、加成數字、文字與翻譯、彈窗開關。
 *
 * Unity 對照：EditMode Test，只驗純邏輯與控制器，不開 Scene。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralGeneConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    buildFactorInheritFeedback,
    factorInheritTexts,
    formatAttackPercent,
    fillTemplate,
} from '../assets/scripts/core/systems/FactorInheritFeedback';
import { buildFactorDictionary } from '../assets/scripts/core/systems/FactorInheritance';
import {
    FACTOR_FEEDBACK_MAX_ROWS,
    FactorInheritFeedbackPopupController,
    factorInheritFeedbackView,
    type FactorInheritFeedbackButtonBinding,
    type FactorInheritFeedbackView,
} from '../assets/scripts/ui/core/FactorInheritFeedbackPopupController';

function gene(id: string, level: number, isLocked: boolean, displayName?: string): GeneralGeneConfig {
    return { id, type: 'blue', level, isLocked, discoveryLevel: 1, displayName } as GeneralGeneConfig;
}

const DICTIONARY = buildFactorDictionary([
    { id: 'f_atk', displayName: '勇猛', category: 'attribute' },
    { id: 'f_luck', displayName: '天命', category: 'fortune' },
]);

export function createFactorInheritFeedbackSuite(): TestSuite {
    const suite = new TestSuite('FactorInheritFeedback (PROG-2-11327 傳承因子回饋)');

    suite.test('沒有因子時列表為空、攻擊 0，文字照實說', () => {
        const fb = buildFactorInheritFeedback([], DICTIONARY);
        assert.equals(0, fb.rows.length);
        assert.equals(0, fb.attackAdded);
        assert.contains(factorInheritTexts(fb).summary, '沒有傳承來的因子');
    });

    suite.test('全部未覺醒：攻擊加成為 0，說明寫明尚未覺醒不加成', () => {
        const fb = buildFactorInheritFeedback([gene('f_atk', 3, true), gene('f_luck', 2, true)], DICTIONARY);
        assert.equals(2, fb.lockedCount);
        assert.equals(0, fb.awakenedCount);
        assert.equals(0, fb.attackAdded);
        const texts = factorInheritTexts(fb);
        assert.contains(texts.note, '尚未覺醒');
        assert.contains(texts.summary, '攻擊 +0%');
    });

    suite.test('已覺醒因子：每星 +1%，3 星的因子加 3%', () => {
        const fb = buildFactorInheritFeedback([gene('f_atk', 3, false)], DICTIONARY);
        assert.equals(1, fb.awakenedCount);
        assert.equals('3', formatAttackPercent(fb.attackAdded));
        assert.equals('3', formatAttackPercent(fb.rows[0].attackAdded));
        assert.contains(factorInheritTexts(fb).summary, '攻擊 +3%');
    });

    suite.test('合計攻擊封頂 25%，超過時標示已達上限', () => {
        const nine = Array.from({ length: 9 }, (_, i) => gene(`x${i}`, 3, false));
        const fb = buildFactorInheritFeedback(nine, DICTIONARY);
        assert.equals('25', formatAttackPercent(fb.attackAdded));
        assert.isTrue(fb.attackCapped);
        assert.contains(factorInheritTexts(fb).summary, '已達上限 25%');
    });

    suite.test('色系來自因子字典 category：attribute 是藍、fortune 是紫', () => {
        const fb = buildFactorInheritFeedback([gene('f_atk', 1, false), gene('f_luck', 1, false)], DICTIONARY);
        const byId = new Map(fb.rows.map((row) => [row.id, row.color]));
        assert.equals('blue', byId.get('f_atk') ?? null);
        assert.equals('purple', byId.get('f_luck') ?? null);
    });

    suite.test('排序：已覺醒在前，其次星等高到低', () => {
        const fb = buildFactorInheritFeedback([gene('locked_big', 3, true, '鎖定大'), gene('open_small', 1, false, '開放小'), gene('open_big', 2, false, '開放大')], DICTIONARY);
        assert.equals('開放大', fb.rows[0].name);
        assert.equals('開放小', fb.rows[1].name);
        assert.equals('鎖定大', fb.rows[2].name);
    });

    suite.test('沒有 displayName 時退回字典名稱，再退回 id', () => {
        const fb = buildFactorInheritFeedback([gene('f_atk', 1, false), gene('unknown_x', 1, false)], DICTIONARY);
        const names = fb.rows.map((row) => row.name);
        assert.isTrue(names.includes('勇猛'));
        assert.isTrue(names.includes('unknown_x'));
    });

    suite.test('列文字標出星等與未覺醒狀態，不含「系統」或「AI」字樣', () => {
        const texts = factorInheritTexts(buildFactorInheritFeedback([gene('f_atk', 2, true, '勇猛')], DICTIONARY));
        assert.contains(texts.rowLines[0], '2★');
        assert.contains(texts.rowLines[0], '未覺醒');
        assert.notContains(texts.rowLines[0], '系統');
        assert.notContains(texts.rowLines[0], 'AI');
    });

    suite.test('翻譯函式有被用到：傳入的 key 會取代中文備用字', () => {
        const fb = buildFactorInheritFeedback([gene('f_atk', 1, false)], DICTIONARY);
        const texts = factorInheritTexts(fb, (key) => `[${key}]`);
        assert.equals('[lineage.factorFeedback.title]', texts.title);
        assert.equals('[lineage.factorFeedback.summary]', texts.summary.split(' ')[0]);
    });

    suite.test('佔位符依序代入；沒有對應參數時保留原樣', () => {
        assert.equals('共 3 個', fillTemplate('共 {0} 個', [3]));
        assert.equals('x 與 {1}', fillTemplate('{0} 與 {1}', ['x']));
    });

    suite.test('彈窗文字：標題帶子嗣名，超過上限的因子以一行說明收尾', () => {
        const genes = Array.from({ length: FACTOR_FEEDBACK_MAX_ROWS + 2 }, (_, i) => gene(`g${i}`, 1, false, `因子${i}`));
        const view = factorInheritFeedbackView('小明', genes, DICTIONARY);
        assert.equals('小明的傳承來的因子', view.texts.feedbackTitle);
        assert.contains(view.texts.feedbackRows, '另有 2 個因子未列出');
        assert.equals('知道了', view.texts.btnFeedbackCloseLabel);
    });

    suite.test('控制器：未掛載時 open 回傳 false；掛載後 open 會套用文字並開窗，關窗後隱藏', async () => {
        const applied: FactorInheritFeedbackView[] = [];
        const host = { node: { active: false } };
        let bindings: FactorInheritFeedbackButtonBinding[] = [];
        const controller = new FactorInheritFeedbackPopupController<typeof host>({
            mountHost: async (b) => { bindings = b; return host; },
            apply: (_h, view) => { applied.push(view); },
        });

        assert.isFalse(controller.open('小明', [gene('f_atk', 1, false)], DICTIONARY));
        await controller.mount();
        assert.isFalse(host.node.active, '掛載後預設隱藏');
        assert.equals('btnFeedbackClose', bindings[0].buttonId);

        assert.isTrue(controller.open('小明', [gene('f_atk', 1, false)], DICTIONARY));
        assert.isTrue(host.node.active);
        assert.equals(1, applied.length);
        assert.contains(applied[0].texts.feedbackSummary, '攻擊 +1%');

        bindings[0].handler();
        assert.isFalse(host.node.active);
    });

    return suite;
}
