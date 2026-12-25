/**
 * UiKitPractice1225.test.ts — 目標牌夾在兩面牆之間、偵查與俘虜窗版面、「更多」組名讓開框線（PROG-2-12785）。
 */
import { assert, TestSuite } from './TestRunner';
import { year1CardFit } from '../assets/scripts/ui/core/Year1CardFit';

interface Spec { id?: string; name: string; widget?: Record<string, number>; width?: number; height?: number; children?: Spec[] }

function nodes(file: string): Map<string, Spec> {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const fs = require('fs') as typeof import('fs');
    const out = new Map<string, Spec>();
    const walk = (n: Spec): void => { out.set(n.id ?? n.name, n); (n.children ?? []).forEach(walk); };
    walk(JSON.parse(fs.readFileSync(`assets/resources/ui-spec/layouts/${file}`, 'utf8')).root);
    return out;
}

export function createUiKitPractice1225Suite(): TestSuite {
    const suite = new TestSuite('UI 製作組練習（目標牌、偵查窗、俘虜窗）');

    suite.test('目標牌：手機橫拿不超出兩牆之間，字 12、按鈕 44 css px 以上；大螢幕維持原樣', () => {
        const scale = 375 / 1080;
        const fit = year1CardFit(658, scale);
        assert.isTrue(fit.compact && fit.width <= 658);
        assert.isTrue(fit.font * scale >= 12 && fit.buttonHeight * scale >= 44 && fit.buttonWidth * scale >= 44);
        assert.isTrue(fit.textWidth > 0 && fit.lineHeight * 2 <= fit.height);
        const wide = year1CardFit(null, 1);
        assert.equals('false|760', `${wide.compact}|${wide.width}`);
    });

    suite.test('偵查窗：直橫的按鈕都至少 44 css px', () => {
        for (const [file, scale] of [['scout-panel-main.json', 375 / 1080], ['scout-panel-main.portrait.json', 375 / 1080]] as const) {
            for (const [id, n] of nodes(file)) if (/^btnScout/.test(id)) assert.isTrue((n.height ?? 0) * scale >= 44, `${file} ${id}`);
        }
    });

    suite.test('偵查窗直版：底部兩鈕中間留縫', () => {
        const n = nodes('scout-panel-main.portrait.json');
        const [a, b] = ['btnScoutCancel', 'btnScoutSortie'].map((id) => n.get(id)!);
        const gap = n.get('scoutCard')!.width! - a.widget!.left - a.width! - b.width! - b.widget!.right;
        assert.isTrue(gap >= 24, `只剩 ${gap}`);
    });

    suite.test('俘虜窗：立繪裁切框在外框內；直拿由下往上排，主鈕、選項、對白不重疊', () => {
        for (const file of ['prisoner-disposal-main.json', 'prisoner-disposal-main.portrait.json']) {
            const w = nodes(file).get('dispPortraitMask')!.widget!;
            for (const side of ['top', 'bottom', 'left', 'right']) assert.isTrue(w[side] >= 20, `${file} ${side}`);
        }
        const n = nodes('prisoner-disposal-main.portrait.json');
        const order = ['btnDispPrimary', 'dispChoosePanel', 'dispBubble', 'dispName'];
        for (let i = 1; i < order.length; i++) {
            const below = n.get(order[i - 1])!;
            assert.isTrue(below.widget!.bottom + below.height! <= n.get(order[i])!.widget!.bottom, `${order[i]} 壓到 ${order[i - 1]}`);
        }
        assert.isTrue(n.get('dispPortraitFrame')!.widget!.bottom >= n.get('dispName')!.widget!.bottom + n.get('dispName')!.height!);
    });

    return suite;
}
