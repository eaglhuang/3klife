/**
 * BattleLabelCacheModes.test.ts — 戰鬥標籤點陣快取補齊（第2段）
 * 鎖住：徽章字、生命環字、SP 飄字、格上圖示字一律 BITMAP；不引入 CHAR（字元圖集是稀缺預算）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';

const read = (rel: string): string => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

export function createBattleLabelCacheModesSuite(): TestSuite {
    const suite = new TestSuite('BattleLabelCacheModes (戰鬥標籤點陣快取)');
    const UR = 'assets/scripts/battle/views/UnitRenderer.ts';
    const TB = 'assets/scripts/battle/views/TileBuffMarkers.ts';

    suite.test('徽章字（createBadgeSegment）建立時即設 BITMAP', () => {
        const src = read(UR);
        const start = src.indexOf('private createBadgeSegment(');
        const body = src.slice(start, src.indexOf('\n  }\n', start));
        assert.isTrue(body.includes('setCacheModeDeferred(label, Label.CacheMode.BITMAP);'), '徽章字要點陣快取');
        assert.isTrue(body.indexOf('setCacheModeDeferred') > body.indexOf('label.verticalAlign'), '要在外框與對齊設好之後才切');
    });

    suite.test('生命環字（buildVitalityRing）與 SP 飄字設 BITMAP，描邊與字級不動', () => {
        const src = read(UR);
        const ring = src.slice(src.indexOf('private buildVitalityRing('), src.indexOf('private drawVitalityRing('));
        assert.isTrue(ring.includes('setCacheModeDeferred(label, Label.CacheMode.BITMAP);'), '生命環字要點陣快取');
        assert.isTrue(ring.includes('label.outlineWidth = 2;'), '生命環描邊寬不可變');
        const sp = src.slice(src.indexOf('const floatNode = new Node(`SP_GAIN`)'), src.indexOf('floatNode.setPosition(startPos);'));
        assert.isTrue(sp.includes('setCacheModeDeferred(label, Label.CacheMode.BITMAP);'), 'SP 飄字要點陣快取');
        assert.isTrue(sp.includes('label.fontSize = spStyle.fontSize;'), 'SP 飄字字級仍讀樣式表');
    });

    suite.test('格上圖示字（makeLabel）設 BITMAP，字級與對齊不動', () => {
        const src = read(TB);
        const start = src.indexOf('private makeLabel(');
        const body = src.slice(start, src.indexOf('\n  }\n', start));
        assert.isTrue(body.includes('setCacheModeDeferred(label, Label.CacheMode.BITMAP);'), '格上圖示字要點陣快取');
        assert.isTrue(body.includes('label.fontSize = fontSize;'));
        assert.isTrue(body.includes('label.overflow = Label.Overflow.NONE;'));
    });

    suite.test('本段不引入 CHAR 快取（全專案字元圖集是稀缺預算）', () => {
        for (const rel of [UR, TB]) {
            assert.isFalse(read(rel).includes('CacheMode.CHAR'), `${rel} 不可用 CHAR`);
        }
    });

    return suite;
}
