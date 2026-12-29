/**
 * LukHiddenTextUnified.test.ts — 運氣（LUK）隱藏時的畫面文字統一為「未知」
 *
 * 鎖住：
 *   (a) 武藝欄（詳情能力列）隱藏文字為「未知」，沿用 ui.general.ux.id_unknown；
 *   (b) 總覽「運」字隱藏文字為「未知」（測的是 buildGeneralDetailOverview 輸出的字串）；
 *   (c) 所有隱藏文字不含「???」與「Lv46」。
 * 只改顯示文字，可見判定（isLukVisible）不在本測試範圍。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { lukHiddenText } from '../assets/scripts/ui/core/LuckTexts';
import { lukDisplayText } from '../assets/scripts/core/systems/LuckVisibility';
import { buildGeneralDetailOverview } from '../assets/scripts/ui/components/GeneralDetailOverviewMapper';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';

const PROJECT_ROOT = path.resolve(__dirname, '..');

function overviewLukSegment(lukVisible: boolean | undefined): string {
    const config = { id: 'luk-test', name: '測試', lukVisible } as unknown as GeneralConfig;
    const summary = buildGeneralDetailOverview(config).cards.coreStatsSummary;
    const firstLine = summary.split('\n')[0];
    return firstLine.split(' / ').pop() ?? '';
}

export function createLukHiddenTextUnifiedSuite(): TestSuite {
    const suite = new TestSuite('LukHiddenTextUnified (運氣隱藏文字統一為未知)');

    suite.test('(a) 武藝欄隱藏文字為「未知」（StatsChild 走 lukHiddenText）', () => {
        assert.equals('未知', lukHiddenText());
        const statsChild = fs.readFileSync(
            path.join(PROJECT_ROOT, 'assets/scripts/ui/components/general-detail/GeneralDetailStatsChild.ts'),
            'utf8',
        );
        assert.isFalse(statsChild.includes("'???'"), '武藝欄與天賦欄不可再寫死 ???');
    });

    suite.test('(b) 總覽「運」字隱藏時為「運 未知」，可見時仍顯示數值', () => {
        assert.equals('運 未知', overviewLukSegment(false));
        assert.equals('運 未知', overviewLukSegment(undefined));
        assert.isFalse(overviewLukSegment(true).includes('未知'));
    });

    suite.test('(c) 所有 LUK 隱藏文字不含「???」與「Lv46」', () => {
        const hiddenTexts = [
            lukHiddenText(),
            lukDisplayText(78, false),
            overviewLukSegment(false),
        ];
        for (const text of hiddenTexts) {
            assert.isFalse(text.includes('???'), `含 ???：${text}`);
            assert.isFalse(text.includes('Lv46'), `含 Lv46：${text}`);
        }
    });

    return suite;
}
