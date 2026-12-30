/**
 * AcademyInterruptView — 學府打斷彈窗的 FlowView（PROG-2-9190）
 *
 * 涵蓋：四種打斷的選項鈕數、單鍵型與選擇型的確認鈕啟用條件、已選高亮、戰法顯示名走 tactic-library、
 * 門風特質不外露內部 id、文案 key 對照、版面節點 id 對照（academy-interrupt-main）。
 *
 * Unity 對照：EditMode Test 驗證彈窗 ViewModel，不啟動場景。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { academyInterruptView, ACADEMY_INTERRUPT_OPTION_SLOTS, isChoiceInterrupt, type InterruptViewModel } from '../assets/scripts/ui/core/AcademyInterruptView';
import { configureAcademyStories } from '../assets/scripts/core/systems/nurture/AcademyStoryTexts';
import type { StoryConfigV1 } from '../assets/scripts/shared/story/StoryConfig';
import type { AcademyFlowTextLookup, AcademyFlowViewState } from '../assets/scripts/ui/core/AcademyFlowView';

const ROOT = path.resolve(__dirname, '..');

/** 有模板的文案字典；查無的 key 原樣回傳（與正式 i18n 行為一致） */
const DICT: Record<string, string> = {
    'ui.academy.int.picked': '▶ {0}',
    'ui.academy.int.midterm.STRENGTH.name': '強項深耕',
    'ui.academy.int.midterm.BALANCE.name': '補強均衡',
    'ui.academy.int.midterm.NOURISH.name': '養精蓄銳',
    'ui.academy.int.midterm.STRENGTH.desc': '最高 {0}% 其餘 {1}%',
    'ui.academy.int.midterm.BALANCE.desc': '最低 {0}% 多耗 {1}',
    'ui.academy.int.midterm.NOURISH.desc': '每回合 {0}',
    'ui.academy.flow.int.title': '身體{0}',
};
const lookup: AcademyFlowTextLookup = (key) => DICT[key] ?? key;

function vm(patch: Partial<InterruptViewModel> & Pick<InterruptViewModel, 'kind' | 'options'>): InterruptViewModel {
    return { picked: null, traitSeeds: [], ...patch };
}

function layoutIds(name: string): Set<string> {
    const json = JSON.parse(fs.readFileSync(path.join(ROOT, `assets/resources/ui-spec/layouts/${name}.json`), 'utf8')) as { root: unknown };
    const ids = new Set<string>();
    const walk = (n: { id?: string; children?: unknown[] }): void => {
        if (n.id) ids.add(n.id);
        for (const c of n.children ?? []) walk(c as { id?: string; children?: unknown[] });
    };
    walk(json.root as { id?: string; children?: unknown[] });
    return ids;
}

function optionsActive(state: AcademyFlowViewState): number {
    let n = 0;
    for (let i = 0; i < ACADEMY_INTERRUPT_OPTION_SLOTS; i++) if (state.actives[`interruptOption${i}`]) n++;
    return n;
}

export function createAcademyInterruptViewSuite(): TestSuite {
    const suite = new TestSuite('AcademyInterruptView (學府打斷彈窗 PROG-2-9190)');

    // 文案 key 走劇情資料（story-config.json 的 popup）；先載入正式劇本
    const story = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/resources/data/story-config.json'), 'utf8')) as StoryConfigV1;
    configureAcademyStories(story);

    suite.test('選擇型：期中三個方針都可點；未選前確認鈕停用，選定後才可按', () => {
        const unpicked = academyInterruptView(vm({ kind: 'MIDTERM', options: ['STRENGTH', 'BALANCE', 'NOURISH'] }), lookup);
        assert.equals(3, optionsActive(unpicked));
        assert.isFalse(unpicked.enabled.interruptConfirm);
        assert.equals('ui.academy.int.btn.choose', unpicked.texts.interruptConfirmLabel);
        const picked = academyInterruptView(vm({ kind: 'MIDTERM', options: ['STRENGTH', 'BALANCE', 'NOURISH'], picked: 'BALANCE' }), lookup);
        assert.isTrue(picked.enabled.interruptConfirm);
        assert.equals('▶ 補強均衡\n最低 130% 多耗 5', picked.texts.interruptOptionLabel1);
        assert.equals('強項深耕\n最高 120% 其餘 90%', unpicked.texts.interruptOptionLabel0);
        assert.equals('養精蓄銳\n每回合 10', unpicked.texts.interruptOptionLabel2);
    });

    suite.test('弱冠禮：戰法名走 tactic-library；門風特質顯示「先祖門風」不外露 id；查無名回未知戰法', () => {
        const state = academyInterruptView(vm({
            kind: 'COMING_OF_AGE',
            options: ['TAC_TEST', 'TRAIT_SEED_X', 'TAC_UNKNOWN'],
            traitSeeds: ['TRAIT_SEED_X'],
            tacticName: (id) => (id === 'TAC_TEST' ? '測試戰法' : undefined),
        }), lookup);
        assert.equals(3, optionsActive(state));
        assert.equals('測試戰法', state.texts.interruptOptionLabel0);
        assert.equals('ui.academy.int.trait_seed', state.texts.interruptOptionLabel1);
        assert.equals('ui.academy.int.tactic_unknown', state.texts.interruptOptionLabel2);
        assert.isTrue(state.texts.interruptOptionLabel1.indexOf('TRAIT_SEED_X') < 0, '特質內部 id 不外露');
        assert.isFalse(state.enabled.interruptConfirm, '未點選前不可確認');
    });

    suite.test('單鍵型：共鳴只顯示見證鈕（三個選項鈕全隱藏），確認即可按', () => {
        const state = academyInterruptView(vm({ kind: 'RESONANCE', options: ['WITNESS'] }), lookup);
        assert.isFalse(isChoiceInterrupt('RESONANCE'));
        assert.equals(0, optionsActive(state));
        assert.isTrue(state.actives.interruptConfirm);
        assert.isTrue(state.enabled.interruptConfirm);
        assert.equals('ui.academy.int.btn.witness', state.texts.interruptConfirmLabel);
        assert.equals('ui.academy.int.hint.single', state.texts.interruptHint);
    });

    suite.test('單鍵型：結業確認只顯示結業鈕，四種打斷的鈕文案各自對應', () => {
        const state = academyInterruptView(vm({ kind: 'GRADUATION', options: ['CONFIRM'] }), lookup);
        assert.equals(0, optionsActive(state));
        assert.isTrue(state.enabled.interruptConfirm);
        assert.equals('ui.academy.int.btn.graduate', state.texts.interruptConfirmLabel);
    });

    suite.test('文案：標題與內文讀劇情資料的 popup key，內文把標題代入 {0}', () => {
        const state = academyInterruptView(vm({ kind: 'MIDTERM', options: ['STRENGTH'] }), lookup);
        assert.equals('期中考評', state.texts.interruptTitle, '標題 key 查無譯文時退回 zh-TW 預設');
        assert.equals('身體期中考評', state.texts.interruptBody);
    });

    suite.test('期中：打斷點出現時已結算的達標／未達標獎懲，接在內文後面，選方針前就看得到', () => {
        const plain = academyInterruptView(vm({ kind: 'MIDTERM', options: ['STRENGTH'] }), lookup);
        const met = academyInterruptView(vm({ kind: 'MIDTERM', options: ['STRENGTH'], midtermResult: '期中達標：五維合計達 600，各項 +5' }), lookup);
        assert.equals(`${plain.texts.interruptBody}\n\n期中達標：五維合計達 600，各項 +5`, met.texts.interruptBody, '結果接在原內文後');
        assert.equals(plain.texts.interruptOptionLabel0, met.texts.interruptOptionLabel0, '方針選項文字不受結果影響');
        const other = academyInterruptView(vm({ kind: 'COMING_OF_AGE', options: ['TACTIC_X'], midtermResult: '不該出現' }), lookup);
        assert.isFalse(other.texts.interruptBody.indexOf('不該出現') >= 0, '只有期中打斷才顯示結果');
    });

    suite.test('季事件：選擇型，顯示類別、事件名與 A／B 兩個選項；點選前不可確認，鈕不寫結業', () => {
        const model = vm({ kind: 'SEASON_EVENT', options: ['A', 'B'], seasonEventId: 'SE_STUDY_CIRCLE' });
        const state = academyInterruptView(model, lookup);
        assert.isTrue(isChoiceInterrupt('SEASON_EVENT'));
        assert.equals('季事件', state.texts.interruptTitle);
        assert.equals('讀書會缺人手', state.texts.interruptBody);
        assert.equals(2, optionsActive(state));
        assert.equals('硬著頭皮加入（至少有點心）', state.texts.interruptOptionLabel0);
        assert.equals('裝忙溜回宿舍', state.texts.interruptOptionLabel1);
        assert.equals('ui.academy.int.btn.choose', state.texts.interruptConfirmLabel);
        assert.equals('ui.academy.int.hint.choice', state.texts.interruptHint);
        assert.isFalse(state.enabled.interruptConfirm);
        const picked = academyInterruptView({ ...model, picked: 'B' }, lookup);
        assert.equals('▶ 裝忙溜回宿舍', picked.texts.interruptOptionLabel1);
        assert.isTrue(picked.enabled.interruptConfirm);
    });

    suite.test('版面 id 對照：四種打斷產生的每個 key 都是 academy-interrupt-main 的節點 id', () => {
        const ids = layoutIds('academy-interrupt-main');
        const states = [
            academyInterruptView(vm({ kind: 'MIDTERM', options: ['STRENGTH', 'BALANCE', 'NOURISH'], picked: 'STRENGTH' }), lookup),
            academyInterruptView(vm({ kind: 'COMING_OF_AGE', options: ['A', 'B', 'C'] }), lookup),
            academyInterruptView(vm({ kind: 'RESONANCE', options: ['WITNESS'] }), lookup),
            academyInterruptView(vm({ kind: 'GRADUATION', options: ['CONFIRM'] }), lookup),
        ];
        for (const st of states) {
            for (const block of [st.texts, st.actives, st.enabled]) {
                for (const key of Object.keys(block)) assert.isTrue(ids.has(key), `layout 缺少節點 ${key}`);
            }
        }
    });

    return suite;
}
