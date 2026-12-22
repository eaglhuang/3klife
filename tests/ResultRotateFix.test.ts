import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { battleResultView, type BattleResultInput } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { containScale } from '../assets/scripts/ui/components/AvatarContain';

const t = battleResultText();

function winInput(): BattleResultInput {
    return {
        outcome: 'win', stars: 3, heroId: 'zhang-fei', talk: { name: '張飛', line: '俺就說吧！' },
        exp: [
            { id: 'g0', name: '張飛', level: 7, gain: 80, levelUp: false, mvp: true },
            { id: 'g1', name: '張郃', level: 8, gain: 75, levelUp: true, mvp: false },
        ],
        rewards: [{ id: 'gold', label: '銅錢', value: '+100', dest: 'bag' }],
        howToWin: [], whereLost: [], keep: [],
        report: { goals: [], highlight: null, stats: [], why: '打贏了。' },
        replayAllowed: true,
    } as unknown as BattleResultInput;
}

/** 取出結果頁所有按鈕，確認每顆都完整落在畫面內 */
function assertButtonsInside(width: number, height: number): void {
    const view = battleResultView(winInput(), 'main', t);
    const screen = battleResultScreen(width, height, view, t, undefined);
    // 畫面座標是邏輯單位（frame.w／frame.h），不是實體像素
    const { w: fw, h: fh } = screen.frame;
    const buttons = screen.items.filter((it) => it.k === 'button') as Array<{ name: string; x: number; y: number; w: number; h: number }>;
    assert.isTrue(buttons.length >= 2, `${width}x${height} 按鈕數不足`);
    for (const b of buttons) {
        assert.isTrue(b.x >= 0 && b.x + b.w <= fw, `${b.name} 橫向超出 ${width}x${height}`);
        assert.isTrue(b.y >= 0 && b.y + b.h <= fh, `${b.name} 縱向超出 ${width}x${height}（y=${b.y} h=${b.h}）`);
    }
}

export function createResultRotateFixSuite(): TestSuite {
    const suite = new TestSuite('ResultRotateFix');

    suite.test('結算頁按鈕列在直拿 390x844 內', () => assertButtonsInside(390, 844));
    suite.test('結算頁按鈕列在橫拿 844x390 內', () => assertButtonsInside(844, 390));

    suite.test('立繪等比縮放：直長框放寬圖時不超過框，寬高比不變', () => {
        const s = containScale(156, 156, 300, 600);
        assert.isTrue(Math.abs(s - 0.26) < 1e-9, `縮放倍率錯誤 ${s}`);
        assert.isTrue(Math.abs(300 * s / (600 * s) - 0.5) < 1e-9, '寬高比被改動');
        assert.isTrue(300 * s <= 156 + 1e-9 && 600 * s <= 156 + 1e-9, '超出框');
    });

    suite.test('立繪等比縮放：無效尺寸回 1', () => {
        assert.equals(1, containScale(0, 100, 300, 600));
        assert.equals(1, containScale(100, 100, 0, 600));
    });

    suite.test('viewport meta 有 minimum-scale=1 且不鎖縮放', () => {
        const tpl = fs.readFileSync(path.resolve(__dirname, '../build-templates/web-desktop/index.ejs'), 'utf8');
        assert.isTrue(/minimum-scale=1/.test(tpl), '缺 minimum-scale=1');
        assert.isTrue(!/maximum-scale|user-scalable=no/.test(tpl), '不應鎖縮放');
    });

    return suite;
}
