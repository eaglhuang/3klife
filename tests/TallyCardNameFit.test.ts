/**
 * TallyCardNameFit.test.ts — 虎符卡名：先分兩行再縮字，縮到底還放不下才加「…」；按鈕圖示與字合成一組置中。
 */
import { assert, TestSuite } from './TestRunner';
import { captionWidth, centeredIconRow } from '../assets/scripts/ui/components/BattleButtonTheme';
import { fitTallyCardName } from '../assets/scripts/ui/core/TallyCardNameFit';

export function createTallyCardNameFitSuite(): TestSuite {
    const suite = new TestSuite('TallyCardNameFit (虎符卡名)');

    suite.test('短名一行、字級不變', () => {
        assert.equals('虎豹騎|30', `${fitTallyCardName('虎豹騎', 200, 30, 20).lines.join('/')}|${fitTallyCardName('虎豹騎', 200, 30, 20).font}`);
    });

    suite.test('英文長名在空白處分兩行，字級不低於下限，每行都放得進去', () => {
        const names = ['Tiger and Leopard Cavalry', 'White Feather Guard', 'Yellow Turban Strongmen of Yingchuan', 'Qingzhou'];
        for (const name of names) {
            for (const width of [110, 150, 220]) {
                const fit = fitTallyCardName(name, width, 30, 20);
                assert.isTrue(fit.lines.length <= 2 && fit.font >= 20, `${name} ${width}`);
                for (const line of fit.lines) assert.isTrue(captionWidth(line, fit.font) <= width, `${line} 超出 ${width}`);
            }
        }
        assert.equals('Tiger and/Leopard Cavalry', fitTallyCardName('Tiger and Leopard Cavalry', 330, 30, 20).lines.join('/'));
        assert.isTrue(fitTallyCardName(names[2], 110, 30, 20).lines.some((l) => l.endsWith('…')));
    });

    suite.test('按鈕圖示在左時，圖示加文字整組在正中；放不下就縮字框不出界', () => {
        const row = centeredIconRow(240, 34, 100);
        assert.isTrue(Math.abs((row.iconX - 17) + (row.textX + 50)) < 1e-6, '左右留白不相等');
        const tight = centeredIconRow(120, 34, 300);
        assert.isTrue(tight.iconX - 17 >= -60 && tight.textX + tight.textW / 2 <= 60);
    });

    return suite;
}
