import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { battleResultView, type BattleResultInput } from '../assets/scripts/ui/coreux/BattleResultModel';
import { battleResultScreen } from '../assets/scripts/ui/coreux/BattleResultLayout';
import { battleResultText } from '../assets/scripts/ui/coreux/BattleResultText';
import { containScale, fitKeepRatioSize } from '../assets/scripts/ui/components/AvatarContain';
import { pickResultFitSize, victoryPanelFit, victoryPanelNeedsRebuild } from '../assets/scripts/ui/components/ResultFitSize';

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

    suite.test('立繪框尺寸改變（轉向）後，圖仍保持原比例', () => {
        const frameW = 300, frameH = 600;
        for (const [bw, bh] of [[156, 156], [140, 200], [400, 120], [90, 300]]) {
            const r = fitKeepRatioSize(bw, bh, frameW, frameH);
            assert.isTrue(Math.abs(r.w / r.h - frameW / frameH) < 1e-9, `框 ${bw}x${bh} 比例被改動`);
            assert.isTrue(r.w <= bw + 1e-9 && r.h <= bh + 1e-9, `框 ${bw}x${bh} 超出`);
        }
    });

    suite.test('結算重排尺寸優先取畫布可見尺寸，父層較晚更新時不用舊值', () => {
        const stale = { w: 844, h: 390 };
        const visible = { w: 390, h: 844 };
        assert.equals(390, pickResultFitSize(visible, stale).w);
        assert.equals(844, pickResultFitSize(visible, stale).h);
        assert.equals(390, pickResultFitSize(null, { w: 390, h: 844 }).w);
        assert.equals(1920, pickResultFitSize(null, null).w);
    });

    suite.test('直→橫→直連續轉向，每次用可見尺寸排版，按鈕列都在畫面內', () => {
        const sizes = [[390, 844], [844, 390], [390, 844], [844, 390]];
        let stale = { w: 390, h: 844 };
        for (const [w, h] of sizes) {
            const fit = pickResultFitSize({ w, h }, stale); // 父層仍是上一個方向的尺寸
            assert.equals(w, fit.w, `轉向後寬度沒跟上 ${w}x${h}`);
            assert.equals(h, fit.h, `轉向後高度沒跟上 ${w}x${h}`);
            assertButtonsInside(fit.w, fit.h);
            stale = { w, h };
        }
    });

    suite.test('勝利版面：尺寸變了才重建，沒變或拿不到尺寸不重建', () => {
        const portrait = { w: 1080, h: 2337 };
        const landscape = { w: 2337, h: 1080 };
        const fit = victoryPanelFit({ w: 1920, h: 4155 });
        assert.isTrue(fit.orientation === 'portrait' && Math.abs(1920 / fit.scale - 1080) < 0.01, '戰場直拿要用直式版面並放大到滿版');
        assert.isTrue(victoryPanelFit({ w: 1920, h: 887 }).scale === 1 && victoryPanelFit({ w: 1920, h: 887 }).orientation === 'landscape', '橫拿不變');
        assert.isTrue(victoryPanelNeedsRebuild(portrait, landscape), '直轉橫要重建');
        assert.isTrue(victoryPanelNeedsRebuild(landscape, portrait), '橫轉直要重建');
        assert.isTrue(!victoryPanelNeedsRebuild(portrait, { w: 1080.4, h: 2337 }), '尺寸沒變不重建');
        assert.isTrue(!victoryPanelNeedsRebuild(null, landscape), '還沒建立不重建');
        assert.isTrue(!victoryPanelNeedsRebuild(portrait, { w: 0, h: 0 }), '拿不到尺寸不重建');
    });

    suite.test('勝利版面：各列以當下高度換算才放得進畫面；沿用直式列高轉橫會超出', () => {
        const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/ui-spec/layouts/result-popup-victory.json'), 'utf8'));
        const card = (raw.root.children as Array<Record<string, any>>).find((c) => c.name === 'Card')!;
        const rows = card.children as Array<{ height: string }>;
        const inner = (h: number): number => h - card.widget.top - card.widget.bottom - card.layout.paddingTop - card.layout.paddingBottom;
        const total = (h: number): number => rows.reduce((sum, r) => sum + (parseFloat(r.height) / 100) * inner(h), 0)
            + card.layout.spacing * (rows.length - 1);
        for (const h of [1080, 2337]) assert.isTrue(total(h) <= inner(h), `高 ${h} 建立時各列總高超出`);
        assert.isTrue(total(2337) > inner(1080), '直式列高放進橫式本來就會超出，所以要重建');
    });

    suite.test('viewport meta 有 minimum-scale=1 且不鎖縮放', () => {
        const tpl = fs.readFileSync(path.resolve(__dirname, '../build-templates/web-desktop/index.ejs'), 'utf8');
        assert.isTrue(/minimum-scale=1/.test(tpl), '缺 minimum-scale=1');
        assert.isTrue(!/maximum-scale|user-scalable=no/.test(tpl), '不應鎖縮放');
    });

    return suite;
}
