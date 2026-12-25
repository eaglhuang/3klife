/**
 * OutingPresentation.test.ts — 出巡畫面純資料（判定屬性、路程點數、流派配圖）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { STAT_ICONS } from '../assets/scripts/shared/StatIconConfig';
import { powerAttrOf, routePoints, topAttrOf, OUTING_FAMILY_ART, OUTING_ATTR_ICON } from '../assets/scripts/core/outing/OutingPresentation';

export function createOutingPresentationSuite(): TestSuite {
    const suite = new TestSuite('OutingPresentation (出巡畫面純資料)');

    suite.test('H 取武與統較高者，同分取武', () => {
        assert.equals('lea', powerAttrOf('H', { str: 40, lea: 70, int: 10, cha: 10 }));
        assert.equals('str', powerAttrOf('H', { str: 50, lea: 50, int: 10, cha: 10 }));
    });

    suite.test('M 取魅與智較高者，同分取魅', () => {
        assert.equals('cha', powerAttrOf('M', { str: 10, lea: 10, int: 30, cha: 80 }));
        assert.equals('cha', powerAttrOf('M', { str: 10, lea: 10, int: 60, cha: 60 }));
    });

    suite.test('路程點數：近 2、中 3、遠 4', () => {
        assert.equals(2, routePoints('near'));
        assert.equals(3, routePoints('mid'));
        assert.equals(4, routePoints('far'));
    });

    suite.test('最高屬性、圖示與流派配圖都有值', () => {
        assert.equals('lea', topAttrOf({ str: 20, lea: 90, int: 5, cha: 5 }).key);
        assert.equals(true, OUTING_ATTR_ICON.cha.indexOf('stat_cha') >= 0);
        assert.equals(STAT_ICONS.find(s => s.id === 'cha')!.icon, OUTING_ATTR_ICON.cha);
        assert.equals(true, OUTING_FAMILY_ART.H.length > 0 && OUTING_FAMILY_ART.M.length > 0);
    });

    suite.test('出巡配圖與屬性圖示路徑都對應到 assets/resources 內的實體圖檔', () => {
        // 載入端 resources 路徑（不含副檔名、不含 /spriteFrame 或 /texture）必須有圖檔，否則畫面會留空框
        const root = path.resolve(__dirname, '..', 'assets', 'resources');
        const exists = (p: string) => ['.png', '.jpg'].some(ext => fs.existsSync(path.join(root, p + ext)));
        const toFile = (p: string) => p.replace(/\/(spriteFrame|texture)$/, '');
        for (const p of [OUTING_FAMILY_ART.H, OUTING_FAMILY_ART.M, ...Object.values(OUTING_ATTR_ICON)]) {
            assert.equals(true, exists(toFile(p)), `missing art: ${p}`);
        }
    });

    return suite;
}
