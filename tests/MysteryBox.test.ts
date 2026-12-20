/**
 * MysteryBox.test.ts — 出巡滿分盲盒（PROG-2-12585）。
 */
import * as fs from 'fs';
import * as path from 'path';
import { TestSuite, assert } from './TestRunner';
import { boxEarned, boxKindFor, boxOdds, parseMysteryBoxTable, rollBox, type BoxKind } from '../assets/scripts/core/outing/MysteryBox';

function table() {
    const p = path.join(__dirname, '..', 'assets', 'resources', 'data', 'mystery-box.json');
    return parseMysteryBoxTable(JSON.parse(fs.readFileSync(p, 'utf8')));
}

export function createMysteryBoxSuite(): TestSuite {
    const suite = new TestSuite('MysteryBox (出巡滿分盲盒)');

    suite.test('難度對盒種：EASY/NORMAL 小錦囊、ELITE 名將、ADVANCED 珍寶、HELL 血統；未知難度不發盒', () => {
        const t = table();
        assert.equals('pouch', boxKindFor(t, 'EASY') as string);
        assert.equals('pouch', boxKindFor(t, 'NORMAL') as string);
        assert.equals('general', boxKindFor(t, 'ELITE') as string);
        assert.equals('treasure', boxKindFor(t, 'ADVANCED') as string);
        assert.equals('bloodline', boxKindFor(t, 'HELL') as string);
        assert.isTrue(boxKindFor(t, 'X') === null);
    });

    suite.test('每種盒的機率總和為 100%', () => {
        const t = table();
        for (const k of ['pouch', 'general', 'treasure', 'bloodline'] as BoxKind[]) {
            const sum = boxOdds(t, k).reduce((s, o) => s + o.percent, 0);
            assert.equals(100, Math.round(sum));
        }
    });

    suite.test('稀有度：小錦囊盒沒有卡；名將盒武將卡 1%；珍寶盒武將0.5%傳承1%；血統盒傳承卡 2%', () => {
        const t = table();
        const pct = (k: BoxKind, ty: string) => boxOdds(t, k).filter(o => o.type === ty).reduce((s, o) => s + o.percent, 0);
        assert.equals(0, pct('pouch', 'generalCard') + pct('pouch', 'legacyCard'));
        assert.equals(1, pct('general', 'generalCard'));
        assert.equals(0.5, pct('treasure', 'generalCard'));
        assert.equals(1, pct('treasure', 'legacyCard'));
        assert.equals(2, pct('bloodline', 'legacyCard'));
        assert.equals(98, pct('bloodline', 'bloodlineResource'));
    });

    suite.test('固定種子：同種子同結果（讀檔不重抽）；不同種子會有不同結果', () => {
        const t = table();
        const a = rollBox(t, 'treasure', 'm1#save');
        const b = rollBox(t, 'treasure', 'm1#save');
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        const seen: Record<string, boolean> = {};
        for (let i = 0; i < 200; i++) seen[rollBox(t, 'treasure', `s${i}`).type] = true;
        assert.isTrue(Object.keys(seen).length >= 4);
    });

    suite.test('抽樣分佈：血統盒 5000 次傳承卡約 2%（1%～3.5%）', () => {
        const t = table();
        let n = 0;
        for (let i = 0; i < 5000; i++) if (rollBox(t, 'bloodline', `d${i}`).type === 'legacyCard') n++;
        assert.isTrue(n / 5000 > 0.01 && n / 5000 < 0.035);
    });

    suite.test('boxEarned：只有滿分且有盒種才得盒', () => {
        assert.isTrue(boxEarned(true, 'pouch'));
        assert.isFalse(boxEarned(false, 'pouch'));
        assert.isFalse(boxEarned(true, null));
    });

    return suite;
}
