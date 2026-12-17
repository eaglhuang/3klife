/**
 * AcademyEnrollPageModel.test.ts — 入學選人＋傳承者頁的資料轉換（預選雙親、2 位上限、不湊假資料、帶來什麼）。
 */
import { TestSuite, assert } from './TestRunner';
import {
    defaultLineageChosenIds,
    enrollPageView,
    lineageNoteOf,
    lineagePageView,
    lineagePool,
    toggleLineageChoice,
    type EnrollPageInput,
    type EnrollPageLineageSource,
} from '../assets/scripts/ui/coreux/AcademyEnrollPageModel';

const PA: EnrollPageLineageSource = { id: 'bao-san-niang', name: '鮑三娘', factorNames: ['統率', '魅力'] };
const PB: EnrollPageLineageSource = { id: 'bu-zhi', name: '卜志', factorNames: ['政治'] };
const GA: EnrollPageLineageSource = { id: 'cai-shi', name: '蔡氏', factorNames: [] };

function input(over: Partial<EnrollPageInput> = {}): EnrollPageInput {
    return {
        children: [{ id: 'zhang-bao', name: '張苞', age: 15 }],
        childIndex: 0,
        parents: [PA, PB],
        grandparents: [GA],
        chosenIds: defaultLineageChosenIds([PA, PB]),
        canEnroll: true,
        ...over,
    };
}

export function createAcademyEnrollPageModelSuite(): TestSuite {
    const suite = new TestSuite('AcademyEnrollPageModel');

    suite.test('預選雙親（最多 2 位）；傳承池雙親在前、祖父母在後、同 id 不重複', () => {
        assert.equals(defaultLineageChosenIds([PA, PB]).join(','), 'bao-san-niang,bu-zhi');
        assert.equals(defaultLineageChosenIds([PA]).join(','), 'bao-san-niang', '只有一位雙親就只預選一位');
        const pool = lineagePool({ parents: [PA, PB], grandparents: [PA, GA] });
        assert.equals(pool.map((p) => p.id).join(','), 'bao-san-niang,bu-zhi,cai-shi');
    });

    suite.test('點候選：已選就取消、未選且未滿就加入、滿 2 位不動', () => {
        assert.equals(toggleLineageChoice(['bao-san-niang', 'bu-zhi'], 'bu-zhi').join(','), 'bao-san-niang', '取消');
        assert.equals(toggleLineageChoice(['bao-san-niang'], 'cai-shi').join(','), 'bao-san-niang,cai-shi', '加入');
        assert.equals(toggleLineageChoice(['bao-san-niang', 'bu-zhi'], 'cai-shi').join(','), 'bao-san-niang,bu-zhi', '滿了不動');
    });

    suite.test('「帶來什麼」由因子名算出；沒有因子寫明尚無', () => {
        assert.equals(lineageNoteOf(PA), '帶來：統率、魅力');
        assert.equals(lineageNoteOf(GA), '帶來：尚無因子');
    });

    suite.test('傳承者頁：已選在上、其餘在候選；不足兩位照實顯示一位，不補假資料', () => {
        const view = lineagePageView(input({ parents: [PA], grandparents: [], chosenIds: ['bao-san-niang'] }));
        assert.equals(view.chosen.length, 1);
        assert.equals(view.candidates.length, 0, '沒有其他候選就是空');
        assert.equals(view.subtitle, '入學時選 1 位');
        assert.isTrue(view.confirmEnabled);
    });

    suite.test('傳承者頁：候選含祖父母，已選不重複出現在候選', () => {
        const view = lineagePageView(input());
        assert.equals(view.chosen.map((c) => c.id).join(','), 'bao-san-niang,bu-zhi');
        assert.equals(view.candidates.map((c) => c.id).join(','), 'cai-shi');
        assert.isTrue(view.chosen.every((c) => c.picked));
        assert.equals(view.confirmLabel, '確定傳承者（已選 2 / 2）');
    });

    suite.test('沒有任何傳承來源：副標與確定鈕都照實寫，不可確定', () => {
        const view = lineagePageView(input({ parents: [], grandparents: [], chosenIds: [] }));
        assert.equals(view.subtitle, '沒有可選的傳承者');
        assert.isFalse(view.confirmEnabled);
    });

    suite.test('入學選人：候選是孩子，焦點在 childIndex；只有一位就只顯示一位', () => {
        const view = enrollPageView(input());
        assert.equals(view.candidates.length, 1);
        assert.isTrue(view.candidates[0].focus);
        assert.equals(view.heroName, '張苞');
        assert.equals(view.lineageNames.join(','), '鮑三娘,卜志');
        assert.isTrue(view.enrollEnabled);
    });

    suite.test('入學選人：不可入學（控制器判定）時入學鈕停用；沒有孩子時沒有英雄', () => {
        assert.isFalse(enrollPageView(input({ canEnroll: false })).enrollEnabled);
        const empty = enrollPageView(input({ children: [] }));
        assert.equals(empty.candidates.length, 0);
        assert.isFalse(empty.enrollEnabled);
        assert.equals(empty.heroId, '');
    });

    return suite;
}
