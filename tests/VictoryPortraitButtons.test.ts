// @spec-source → 勝利結算直式版面（PROG-2-1225a 戰果按鈕改版）
/**
 * VictoryPortraitButtons.test.ts — 直式勝利結算鈕列版面（純函式，不跑 cc）。
 * 驗證：390x844 與 360x640 下三顆鈕互不重疊、不出界、每顆至少 60 高；
 * 再來一場與返回首頁同寬並排；直式版面檔的鈕列比例與程式常數一致。
 */
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { assert, TestSuite } from './TestRunner';
import {
    VICTORY_PORTRAIT_BUTTON_MIN_H,
    VICTORY_PORTRAIT_BUTTON_ROW_RATIO,
    planVictoryPortraitButtons,
    type VictoryPortraitRect,
} from '../assets/scripts/ui/components/VictoryPortraitButtonPlan';

const ROOT = join(__dirname, '..');
const LAYOUT = 'assets/resources/ui-spec/layouts/result-popup-victory.portrait.json';

/** 卡片尺寸近似：螢幕寬高各留 12 邊距（安全區與卡片外框） */
function cardFor(w: number, h: number): { w: number; h: number } {
    return { w: w - 24, h: h - 24 };
}

function overlaps(a: VictoryPortraitRect, b: VictoryPortraitRect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function inside(r: VictoryPortraitRect, card: { w: number; h: number }): boolean {
    return r.x >= 0 && r.y >= 0 && r.x + r.w <= card.w + 1e-6 && r.y + r.h <= card.h + 1e-6;
}

export function createVictoryPortraitButtonsSuite(): TestSuite {
    const suite = new TestSuite('VictoryPortraitButtons (直式勝利結算鈕列)');
    const sizes: [number, number][] = [[390, 844], [360, 640]];

    for (const [w, h] of sizes) {
        const label = `${w}x${h}`;
        suite.test(`${label}：三顆鈕互不重疊、不出界`, () => {
            const card = cardFor(w, h);
            const p = planVictoryPortraitButtons(card.w, card.h);
            const all = [p.report, p.again, p.home];
            for (const r of all) assert.isTrue(inside(r, card), `出界 ${JSON.stringify(r)}`);
            for (let i = 0; i < all.length; i++) {
                for (let j = i + 1; j < all.length; j++) {
                    assert.isTrue(!overlaps(all[i], all[j]), `重疊 ${i}/${j}`);
                }
            }
        });

        suite.test(`${label}：每顆鈕高至少 ${VICTORY_PORTRAIT_BUTTON_MIN_H}`, () => {
            const card = cardFor(w, h);
            const p = planVictoryPortraitButtons(card.w, card.h);
            for (const r of [p.report, p.again, p.home]) {
                assert.isTrue(r.h >= VICTORY_PORTRAIT_BUTTON_MIN_H, `鈕高 ${r.h} 不足`);
            }
        });
    }

    suite.test('再來一場與返回首頁同寬並排；戰報在上排整排', () => {
        const card = cardFor(390, 844);
        const p = planVictoryPortraitButtons(card.w, card.h);
        assert.isTrue(Math.abs(p.report.w - (card.w - 32)) < 1e-6, '戰報應為整排寬');
        assert.isTrue(Math.abs(p.again.w - p.home.w) < 1e-6, '下排兩顆應等寬');
        assert.isTrue(p.again.y === p.home.y, '再來一場與返回首頁應同一排');
        assert.isTrue(p.again.y > p.report.y, '戰報在上排');
    });

    suite.test('直式版面檔的鈕列高度比例與程式常數一致', () => {
        const abs = join(ROOT, LAYOUT);
        assert.isTrue(existsSync(abs), '版面檔不存在');
        const raw = JSON.parse(readFileSync(abs, 'utf8'));
        const card = raw.root.children.find((c: any) => c.id === 'victoryCard');
        const row = card.children.find((c: any) => c.id === 'buttonRow');
        assert.equals(`${Math.round(VICTORY_PORTRAIT_BUTTON_ROW_RATIO * 100)}%`, row.height);
    });

    return suite;
}

if (require.main === module) {
    createVictoryPortraitButtonsSuite().run().then((results) => {
        const failed = results.filter((r) => !r.passed);
        for (const r of results) console.log(`${r.passed ? 'PASS' : 'FAIL'} ${r.caseName}${r.passed ? "" : " - " + r.error}`);
        console.log(`total ${results.length}, failed ${failed.length}`);
        process.exit(failed.length ? 1 : 0);
    });
}
