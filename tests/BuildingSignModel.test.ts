/**
 * BuildingSignModel.test.ts — 市井大街建築招牌的純邏輯測試（PROG-2-11990）
 */
import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import {
    pressedScale, signBoardRect, signOf, signRects, storefrontRect, validateSignConfig,
} from '../assets/scripts/ui/life/BuildingSignModel';
import type { BuildingSignConfig } from '../assets/scripts/ui/life/BuildingSignModel';
import { layoutStreet } from '../assets/scripts/ui/life/LifeStreetModel';
import type { Rect, StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';

const DATA_DIR = path.join(__dirname, '..', 'assets', 'resources', 'data');
const read = (n: string) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, n), 'utf8'));
const streetCfg = read('life-proto-street.json') as StreetConfig;
const signCfg = read('life-building-signs.json') as BuildingSignConfig;
const symbolParts = Object.keys(read('q-symbol-groups.json').atlas.parts as Record<string, unknown>);
const zhTW = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'assets', 'resources', 'i18n', 'zh-TW.json'), 'utf8')) as Record<string, string>;

function inside(inner: Rect, outer: Rect): boolean {
    const eps = 0.001;
    return inner.x >= outer.x - eps && inner.y >= outer.y - eps
        && inner.x + inner.w <= outer.x + outer.w + eps && inner.y + inner.h <= outer.y + outer.h + eps;
}

function overlap(a: Rect, b: Rect): boolean {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function createBuildingSignModelSuite(): TestSuite {
    const suite = new TestSuite('BuildingSignModel (PROG-2-11990)');

    suite.test('店門招牌：掛在大街底圖、在畫面內、彼此不重疊', () => {
        const layout = signCfg.storefronts;
        assert.equals('mkt_street', layout.sceneId);
        assert.equals('mkt_grocery,mkt_teahouse,mkt_smithy,mkt_tavern,mkt_pharmacy', layout.signs.map((s) => s.venueId).join(','));
        for (const [w, h] of [[2000, 1096], [1280, 720]]) {
            const screen: Rect = { x: -w / 2, y: -h / 2, w, h };
            const rects = layout.signs.map((s) => storefrontRect(s, w, h));
            rects.forEach((r, i) => {
                assert.isTrue(!!zhTW[layout.signs[i].name], `zh-TW 缺 ${layout.signs[i].name}`);
                assert.isTrue(inside(r, screen), `${layout.signs[i].venueId} 出畫面`);
                for (let j = 0; j < i; j++) assert.isTrue(!overlap(r, rects[j]), `${layout.signs[i].venueId} 與 ${layout.signs[j].venueId} 重疊`);
            });
        }
    });

    suite.test('資料：每棟街上建築都有招牌，圖示都是既有符號部件，名稱 key 在 zh-TW 有字', () => {
        const problems = validateSignConfig(signCfg, streetCfg.venues, symbolParts);
        assert.lengthEquals(0, problems);
        for (const v of streetCfg.venues) {
            const sign = signOf(signCfg, v);
            assert.isTrue(!!sign, `缺招牌 ${v}`);
            assert.isTrue(!!zhTW[sign!.name], `zh-TW 缺 ${sign!.name}`);
        }
    });

    suite.test('資料：名稱是兩個字（zh-TW 招牌字數）', () => {
        for (const v of streetCfg.venues) {
            const text = zhTW[signOf(signCfg, v)!.name];
            assert.equals(2, [...text].length, `${v} 名稱不是兩字：${text}`);
        }
    });

    suite.test('validateSignConfig：缺招牌、圖示不存在、招牌不在街上都會報出', () => {
        const signs: BuildingSignConfig['signs'] = { ...signCfg.signs };
        delete signs.mkt_inn;
        signs.mkt_tavern = { icon: 'no_such_part', name: 'life.sign.mkt_tavern' };
        signs.mkt_ghost = { icon: 'dot', name: 'life.sign.mkt_ghost' };
        const broken: BuildingSignConfig = { ...signCfg, signs };
        const problems = validateSignConfig(broken, streetCfg.venues, symbolParts).join('\n');
        assert.isTrue(problems.includes('missing sign: mkt_inn'));
        assert.isTrue(problems.includes('icon is not an existing part: mkt_tavern'));
        assert.isTrue(problems.includes('sign not on street: mkt_ghost'));
    });

    suite.test('招牌板：橫式與直式下，每塊都在自己建築的屋頂之上、不蓋到建築、寬度不超過建築', () => {
        for (const [vw, vh] of [[1280, 720], [720, 1280]]) {
            const layout = layoutStreet(vw, vh, streetCfg);
            for (const cell of layout.cells) {
                const board = signBoardRect(cell.building, layout.ground, signCfg.style);
                const buildingTop = cell.building.y + cell.building.h;
                assert.isTrue(board.y >= buildingTop - 0.001, `${cell.sceneId} 招牌壓到建築（${vw}x${vh}）`);
                assert.isTrue(board.w <= cell.building.w + 0.001, `${cell.sceneId} 招牌比建築寬`);
                assert.isTrue(!overlap(board, cell.building), `${cell.sceneId} 招牌與建築重疊`);
                assert.isTrue(board.x >= -vw / 2 && board.x + board.w <= vw / 2, `${cell.sceneId} 招牌出畫面左右`);
            }
        }
    });

    suite.test('招牌板：同列相鄰兩棟的招牌不互相重疊', () => {
        const layout = layoutStreet(1280, 720, streetCfg);
        for (let i = 0; i < layout.cells.length; i++) {
            for (let j = i + 1; j < layout.cells.length; j++) {
                const a = signBoardRect(layout.cells[i].building, layout.ground, signCfg.style);
                const b = signBoardRect(layout.cells[j].building, layout.ground, signCfg.style);
                assert.isTrue(!overlap(a, b), `招牌 ${i} 與 ${j} 重疊`);
            }
        }
    });

    suite.test('signRects：圖示為正方形、圖示與名稱都在板內、彼此不重疊', () => {
        const board: Rect = { x: 10, y: 20, w: 120, h: 40 };
        const r = signRects(board, signCfg.style);
        assert.isTrue(Math.abs(r.icon.w - r.icon.h) < 0.001, '圖示不是正方形');
        assert.isTrue(inside(r.icon, board), '圖示跑出板外');
        assert.isTrue(inside(r.label, board), '名稱跑出板外');
        assert.isTrue(!overlap(r.icon, r.label), '圖示與名稱重疊');
        assert.isTrue(r.label.w > 0, '名稱沒有寬度');
    });

    suite.test('signRects：板很窄時仍不出現負寬度', () => {
        const r = signRects({ x: 0, y: 0, w: 10, h: 40 }, signCfg.style);
        assert.isTrue(r.label.w >= 0);
        assert.isTrue(r.icon.w <= 10);
    });

    suite.test('pressedScale：按下縮小（0 < 倍率 < 1）', () => {
        const s = pressedScale(signCfg.style);
        assert.isTrue(s > 0 && s < 1, `倍率不合理：${s}`);
    });

    return suite;
}
