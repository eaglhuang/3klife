/** LifeSignClosedTag — 大街打烊招牌的小牌：在畫面內、掛在招牌正下方不蓋店名（純幾何） */
import { assert, TestSuite } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { closedTagRect, portraitStorefront, storefrontRect, type BuildingSignConfig } from '../assets/scripts/ui/life/BuildingSignModel';
import type { Rect } from '../assets/scripts/ui/life/LifeStreetModel';

const cfg: BuildingSignConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'data', 'life-building-signs.json'), 'utf8'));
const portraitList = (cfg.storefronts as unknown as { portraitSigns: Parameters<typeof portraitStorefront>[1] }).portraitSigns;
const SIZES: ReadonlyArray<readonly [number, number, boolean]> = [[390, 844, true], [360, 800, true], [844, 390, false], [1024, 768, false]];

const inside = (r: Rect, w: number, h: number): boolean =>
    r.x >= -w / 2 - 0.5 && r.y >= -h / 2 - 0.5 && r.x + r.w <= w / 2 + 0.5 && r.y + r.h <= h / 2 + 0.5;

export function createLifeSignClosedTagSuite(): TestSuite {
    const suite = new TestSuite('LifeSignClosedTag（打烊小牌幾何）');

    suite.test('每家招牌的打烊小牌都在畫面內，且在招牌正下方（不蓋店名、不與招牌重疊）', () => {
        for (const [w, h, portrait] of SIZES) {
            for (const at0 of cfg.storefronts.signs) {
                const at = portrait ? portraitStorefront(at0, portraitList) : at0;
                const board = storefrontRect(at, w, h);
                const { rect, fontPx } = closedTagRect(board, w, h, '打烊');
                const tag = `${w}x${h} ${at0.venueId}`;
                assert.isTrue(inside(rect, w, h), `${tag} 小牌出畫面`);
                assert.isTrue(rect.y + rect.h <= board.y + 0.01, `${tag} 小牌要在招牌正下方`);
                assert.isTrue(fontPx >= 12 * Math.min(w, h) / 390 - 0.01, `${tag} 字至少 12 CSS px`);
                assert.isTrue(rect.w > 0 && rect.h > 0, `${tag} 小牌有大小`);
            }
        }
    });

    suite.test('小牌置中於招牌之下，且 CSS px 依畫布短邊換算', () => {
        const board: Rect = { x: -50, y: 100, w: 100, h: 40 };
        const { rect, fontPx } = closedTagRect(board, 390, 844, '打烊');
        assert.equals(13, fontPx, '390 寬 css=1，字 13 px');
        assert.isTrue(Math.abs(rect.x + rect.w / 2) < 1e-9, '以招牌中心為中線（board 中心 x=0）');
        const ratio = closedTagRect(board, 780, 1688, '打烊');
        assert.isTrue(Math.abs(ratio.fontPx - 2 * fontPx) <= 1, '畫布加倍，字也加倍');
    });

    suite.test('英文 Closed 寬度依字寬估算（半形半寬），不超出畫面', () => {
        const board: Rect = { x: -50, y: 100, w: 100, h: 40 };
        const zh = closedTagRect(board, 390, 844, '打烊').rect;
        const en = closedTagRect(board, 390, 844, 'Closed').rect;
        assert.isTrue(en.w > zh.w, 'Closed 比「打烊」寬（6 個半形字 = 3 em，「打烊」= 2 em）');
        assert.isTrue(Math.abs(en.w - (3 * 13 + 10)) < 1e-9, '6 半形字 = 3 em，加 10 CSS px 留白');
        assert.isTrue(inside(en, 390, 844));
    });

    suite.test('招牌貼近畫面右緣時，小牌夾在畫面內（不出畫面）', () => {
        const board: Rect = { x: 150, y: 100, w: 100, h: 40 };
        const { rect } = closedTagRect(board, 390, 844, 'Closed');
        assert.isTrue(inside(rect, 390, 844), '右緣夾回');
        assert.isTrue(rect.y + rect.h <= board.y + 0.01, '仍在招牌下方');
    });

    suite.test('招牌貼近畫面底緣時，小牌不低於畫面底', () => {
        const board: Rect = { x: 0, y: -400, w: 100, h: 40 };
        const { rect } = closedTagRect(board, 390, 844, '打烊');
        assert.isTrue(inside(rect, 390, 844), '底緣夾回');
    });

    return suite;
}
