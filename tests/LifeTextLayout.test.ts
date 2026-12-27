/**
 * LifeTextLayout.test.ts — 用文字量測驗直拿 412／橫拿 892：三選一、泡泡、浮字不超框不重疊
 */
import { TestSuite, assert } from './TestRunner';
import { capLines, fitText, layoutAffinityFloat, layoutBubble, liftedBubbleY, textWidth, wrapText } from '../assets/scripts/ui/life/LifeTextLayout';
import { layoutLordChoice } from '../assets/scripts/ui/life/LifeLordStepIn';
import { encounterBarRect, layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { isPortrait, uiUnitH } from '../assets/scripts/ui/life/LifePortraitLayout';
import { LIFE_LORD_LINES_ZH } from '../assets/scripts/ui/life/cocos/LifeLordLinesZh';

const SIZES: Array<[number, number]> = [[412, 892], [892, 412]];
type R = { x: number; y: number; w: number; h: number };
const hit = (a: R, b: R): boolean => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01;

export function createLifeTextLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeTextLayout (泡泡、浮字、三選一文字量測)');

    suite.test('三選一：標題、按鈕字、名字塞得進框，框不互疊', () => {
        SIZES.forEach(([w, h]) => {
            const lay = layoutLordChoice(w, h, []);
            const title = LIFE_LORD_LINES_ZH['life.lord.title_pair'].replace('{a}', '鮑三娘').replace('{b}', '夏侯月姬');
            const items: Array<[string, R, number, number]> = [
                [title, lay.title, lay.font, 2],
                ...['stop', 'watch', 'fan'].map((c, i): [string, R, number, number] =>
                    [LIFE_LORD_LINES_ZH[`life.lord.choice.${c}`], { ...lay.buttons[i], h: lay.font * 1.25 }, lay.font, 1]),
                ...['鮑三娘', '夏侯月姬'].map((n, i): [string, R, number, number] => [n, lay.names[i], lay.names[i].h * 0.85, 1]),
            ];
            items.forEach(([text, r, max, lines]) => {
                const fit = fitText(text, r.w - 4, r.h, max, lines);
                assert.isTrue(fit.lines.every((l) => textWidth(l, fit.font) <= r.w), `寬 ${w} ${text}`);
                assert.isTrue(fit.lines.length * Math.round(fit.font * 1.25) <= r.h, `高 ${w} ${text}`);
                assert.isTrue(fit.font >= 12, `字不能太小 ${w} ${text} ${fit.font}`);
            });
            const rects = [lay.title, ...lay.avatars, ...lay.names, ...lay.buttons];
            rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => assert.isFalse(hit(a, b), `重疊 ${w}`)));
        });
    });

    suite.test('大街閒聊泡泡：最多兩行，超出的字截掉並加…，行寬仍在框內', () => {
        const font = 18;
        const long = '這是一段很長很長的街頭閒聊台詞用來測試超過兩行時會不會正確截斷加上省略符號的效果，再補上很多很多字讓它一定超過三行的長度才行';
        const b = layoutBubble(long, font, 12, 80, 400, 2);
        assert.equals(2, b.lines.length);
        assert.isTrue(b.lines[1].endsWith('…'), b.lines[1]);
        assert.isTrue(b.lines.every((l) => textWidth(l, font) + 24 <= b.w), JSON.stringify(b.lines));
        const short = layoutBubble('你好', font, 12, 80, 400, 2);
        assert.equals('你好', short.lines.join(''));
    });
    suite.test('泡泡：長句換行，字在框內、框在畫面內；兩顆上下不重疊', () => {
        SIZES.forEach(([w]) => {
            const font = 25;
            const texts = Object.keys(LIFE_LORD_LINES_ZH).filter((k) => /\.(actor|target)\./.test(k)).map((k) => LIFE_LORD_LINES_ZH[k]);
            texts.forEach((t) => {
                const b = layoutBubble(t, font, 12, 80, font * 9 + 24);
                assert.isTrue(b.w <= w && b.lines.every((l) => textWidth(l, font) + 24 <= b.w), t);
                assert.isTrue(b.lines.length * b.lineH <= b.h, t);
                assert.isTrue(b.lines.join('') === t, `沒掉字 ${t}`);
            });
            // 先說話的人腳點較低（-30）也要讓到後說的泡泡上方
            const y = liftedBubbleY(-30, 90, 0, 90, 75, 6);
            assert.isTrue(-30 + y >= 90 + 75 + 6, '上下分開');
        });
        assert.isTrue(wrapText('一二三。', 10, 30).every((l) => l.charAt(0) !== '。'), '句號不落行首');
    });

    suite.test('浮字：兩人一個、放中間，飄到頂也不碰泡泡', () => {
        const a = { x: 0, y: 0, bodyH: 80 };
        const b = { x: 40, y: -20, bodyH: 80 };
        const f = layoutAffinityFloat(a, b, 35);
        assert.isTrue(f.x === 20, '中間');
        assert.isTrue(f.y <= f.maxY, '起點');
        assert.isTrue(f.maxY + 35 / 2 <= Math.min(a.bodyH, b.y + b.bodyH) + 4, '頂端低於泡泡底');
    });

    suite.test('信封鈕讓開「過去看看」提示卡', () => {
        SIZES.forEach(([w, h]) => {
            const bar = encounterBarRect(w, h, uiUnitH(w, h), isPortrait(w, h));
            const box = layoutMailEnvelope(w, h, layoutFindButton(w, h), [bar]);
            assert.isTrue(box.fits && !hit(box, bar), `${w}x${h}`);
        });
    });

    return suite;
}
