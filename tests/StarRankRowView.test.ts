/**
 * StarRankRowView.test.ts — 武將詳情「星階」列照名冊顯示，不再每位都 4 星（PROG-2-12415）
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import { fillI18nArgs } from '../assets/scripts/core/systems/I18nSystem';
import { starRankRowView } from '../assets/scripts/ui/core/StarRankRowView';

const tr = (_key: string, zhTW: string, ...args: string[]): string => fillI18nArgs(zhTW, args);

export function createStarRankRowViewSuite(): TestSuite {
    const suite = new TestSuite('StarRankRowView (武將詳情星階列)');

    suite.test('剛招到的武將是 1 星，寫出同名卡進度與還差幾張', () => {
        const view = starRankRowView({ name: '關羽' }, tr)!;
        assert.equals(1, view.stars);
        assert.equals('同名卡 0／1', view.hint);
        assert.equals('再抽到 1 張關羽並選「升星」，就升到 2 星', view.detail);
    });

    suite.test('2 星已有 1 張：顯示 1／2，下一張升 3 星', () => {
        const view = starRankRowView({ name: '關羽', bloodlineUltimate: { stageCap: 2 }, starUpCards: 1 }, tr)!;
        assert.equals(2, view.stars);
        assert.equals('同名卡 1／2', view.hint);
        assert.equals('再抽到 1 張關羽並選「升星」，就升到 3 星', view.detail);
    });

    suite.test('滿 5 星不再顯示張數', () => {
        const view = starRankRowView({ name: '關羽', bloodlineUltimate: { stageCap: 5 } }, tr)!;
        assert.equals(5, view.stars);
        assert.equals('已滿 5 星', view.hint);
    });

    suite.test('不在名冊、或子嗣（不用同名卡升星）：整列收起', () => {
        assert.isTrue(starRankRowView(undefined, tr) === null, '不在名冊');
        assert.isTrue(starRankRowView({ name: '關平', fatherId: 'guan-yu' }, tr) === null, '子嗣');
    });

    suite.test('版面沒有寫死的星數，子面板引用的星階節點都在版面裡', () => {
        const read = (rel: string): string => readFileSync(join(__dirname, '..', rel), 'utf8');
        const layout = read('assets/resources/ui-spec/fragments/layouts/character-ds3-overview-content.json');
        assert.isFalse(layout.includes('目前 4 星'), '寫死的 4 星');
        for (const name of ['div_41', 'div_43', 'span_9', 'span_10', 'span_11', 'span_12', 'span_13']) {
            assert.isTrue(layout.includes(`"CharacterDs3TabOverview_${name}"`), name);
        }
    });

    return suite;
}
