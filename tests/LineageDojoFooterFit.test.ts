/**
 * LineageDojoFooterFit.test.ts — 傳承頁直拿頁尾三鈕（返回／抽傳承卡／看其他道場）依字數分配鈕寬，
 * 同一字級、不超框、鈕距留邊；道場頁四格（0.22 寬）直式不超框。
 */
import * as fs from 'fs';
import * as path from 'path';
import {
    LINEAGE_CARD_EDGE_PAD, LINEAGE_PORTRAIT_CELL_W_FRAC, lineageCardArtLayout, lineageCellCenter, lineageFooterButtons,
    lineagePageMetrics, lineageTextEm,
} from '../assets/scripts/ui/components/lineage/LineageTreeCellLayout';
import { TestSuite, assert } from './TestRunner';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

/** 直拿設計寬 1080；高取 1920（設計直式）與 2338（390×844 等比放大到寬 1080） */
const PORTRAIT_HOSTS: ReadonlyArray<{ name: string; w: number; h: number }> = [
    { name: '直 1080×1920', w: 1080, h: 1920 },
    { name: '直 1080×2338（390×844 等比）', w: 1080, h: 2338 },
];

/** PHONE_MIN_FONT 原值（assets/scripts/ui/life/cocos/LifeUiKit.ts:83）；純函式不 import cc，測試帶入同值 */
const PHONE_MIN_FONT = 34;
/** 直拿頁尾鈕的基準字級（LineagePagesView 的 paintButton 預設：min(鈕高×0.45, 60)，直拿鈕高 180） */
const BASE_FONT = 60;

const LABEL_SETS: ReadonlyArray<{ name: string; labels: readonly string[] }> = [
    { name: 'zh-TW', labels: ['返回', '抽傳承卡', '看其他道場'] },
    { name: 'en', labels: ['Back', 'Draw Lineage', 'Other Dojos'] },
    { name: 'ja', labels: ['戻る', '伝承カードを引く', '他の道場'] },
    { name: 'en 長字串', labels: ['Back', 'Draw lineage card', 'Browse other dojos'] },
    { name: 'ja 長字串', labels: ['戻る', '伝承カードを引く', '他の道場を見る'] },
];

const EPS = 1e-6;

export function createLineageDojoFooterFitSuite(): TestSuite {
    const suite = new TestSuite('LineageDojoFooterFit');

    suite.test('lineageTextEm：CJK 1 em、拉丁較窄、空白最窄', () => {
        assert.equals(2, lineageTextEm('返回'));
        assert.equals(4 * 0.55, lineageTextEm('Back'));
        assert.isTrue(lineageTextEm(' ') < lineageTextEm('a'));
    });

    suite.test('三鈕鈕寬依字數：返回最窄；zh-TW 看其他道場最寬', () => {
        for (const host of PORTRAIT_HOSTS) {
            for (const set of LABEL_SETS) {
                const r = lineageFooterButtons(set.labels, host.w, BASE_FONT, PHONE_MIN_FONT);
                const [back, draw, browse] = r.widths;
                assert.isTrue(back < draw && back < browse, `${host.name} ${set.name} 返回應最窄`);
            }
            const zh = lineageFooterButtons(LABEL_SETS[0].labels, host.w, BASE_FONT, PHONE_MIN_FONT);
            assert.isTrue(zh.widths[2] > zh.widths[1] && zh.widths[1] > zh.widths[0], `${host.name} zh 寬度順序`);
            const long = lineageFooterButtons(LABEL_SETS[3].labels, host.w, BASE_FONT, PHONE_MIN_FONT);
            assert.isTrue(long.widths[2] > long.widths[0], `${host.name} 長字串 browse 應寬於 back`);
        }
    });

    suite.test('三鈕同一字級；字級不低於 PHONE_MIN_FONT 且不超過基準', () => {
        for (const host of PORTRAIT_HOSTS) {
            for (const set of LABEL_SETS) {
                const r = lineageFooterButtons(set.labels, host.w, BASE_FONT, PHONE_MIN_FONT);
                assert.isTrue(r.font >= PHONE_MIN_FONT && r.font <= BASE_FONT, `${host.name} ${set.name} font=${r.font}`);
                assert.isTrue(Number.isInteger(r.font), `${host.name} ${set.name} 字級應為整數`);
            }
        }
    });

    suite.test('四語（含長字串）字都放得下鈕內：字寬 + 內距 ≤ 鈕寬，且 fits 為真', () => {
        for (const host of PORTRAIT_HOSTS) {
            for (const set of LABEL_SETS) {
                const r = lineageFooterButtons(set.labels, host.w, BASE_FONT, PHONE_MIN_FONT);
                assert.isTrue(r.fits, `${host.name} ${set.name} 放不下`);
                set.labels.forEach((label, i) => {
                    const textW = lineageTextEm(label) * r.font;
                    assert.isTrue(textW + 12 <= r.widths[i] + EPS, `${host.name} ${set.name} "${label}" 超框 ${textW} > ${r.widths[i]}`);
                });
            }
        }
    });

    suite.test('鈕都在外框內、鈕距 16、離框留 24', () => {
        for (const host of PORTRAIT_HOSTS) {
            for (const set of LABEL_SETS) {
                const r = lineageFooterButtons(set.labels, host.w, BASE_FONT, PHONE_MIN_FONT);
                const left = r.xs[0] - r.widths[0] / 2;
                const right = r.xs[2] + r.widths[2] / 2;
                assert.isTrue(Math.abs(left - (-host.w / 2 + 24)) < EPS, `${host.name} ${set.name} 左留邊`);
                assert.isTrue(Math.abs(right - (host.w / 2 - 24)) < EPS, `${host.name} ${set.name} 右留邊`);
                for (let i = 0; i < 2; i++) {
                    const gap = (r.xs[i + 1] - r.widths[i + 1] / 2) - (r.xs[i] + r.widths[i] / 2);
                    assert.isTrue(Math.abs(gap - 16) < EPS, `${host.name} ${set.name} 鈕距 ${gap}`);
                }
            }
        }
    });

    suite.test('道場頁四格（0.22 寬）直式不超框、相鄰不重疊', () => {
        assert.equals(0.22, LINEAGE_PORTRAIT_CELL_W_FRAC);
        // 四格錨點：LineageTreePageModel.ts 的 SLOT_ANCHORS（predecessor 四格 xFrac）
        const anchors = [0.125, 0.375, 0.625, 0.875];
        for (const host of PORTRAIT_HOSTS) {
            const metrics = lineagePageMetrics(host.w, host.h, true);
            assert.isTrue(metrics.portrait, `${host.name} 應為直式`);
            const cw = metrics.cell.width;
            assert.isTrue(Math.abs(cw - host.w * 0.22) < EPS, `${host.name} 格寬`);
            const centers = anchors.map((a) => lineageCellCenter(a, 0.2, host.w, host.h, metrics.reserve).x);
            const limit = host.w / 2 - LINEAGE_CARD_EDGE_PAD;
            for (const x of centers) {
                assert.isTrue(Math.abs(x) + cw / 2 <= limit + EPS, `${host.name} 格超框 x=${x}`);
            }
            for (let i = 0; i < centers.length - 1; i++) {
                assert.isTrue(centers[i + 1] - centers[i] > cw, `${host.name} 相鄰格重疊`);
            }
            // 字不被切：格內文字寬需容得下 nameFont 的 2 個全形字（最短可辨識名）
            const art = lineageCardArtLayout(cw, metrics.cell.height);
            assert.isTrue(art.textW >= 2 * metrics.cell.nameFont, `${host.name} 格內文字寬 ${art.textW} < 2 字 ${2 * metrics.cell.nameFont}`);
        }
    });

    suite.test('LineagePagesView 直拿頁尾改用 lineageFooterButtons，橫拿分支不動', () => {
        const src = read('assets/scripts/ui/components/lineage/LineagePagesView.ts');
        assert.isTrue(src.includes('lineageFooterButtons('), '未接上純函式');
        assert.isTrue(src.includes('PHONE_MIN_FONT'), '未帶入 PHONE_MIN_FONT');
    });

    return suite;
}
