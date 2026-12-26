/**
 * UiKitPractice1225.test.ts — 目標牌夾在兩面牆之間、偵查與俘虜窗版面、「更多」組名讓開框線（PROG-2-12785）。
 */
import { assert, TestSuite } from './TestRunner';
import { year1CardFit } from '../assets/scripts/ui/core/Year1CardFit';

interface Spec { id?: string; name: string; widget?: Record<string, number>; width?: number; height?: number; type?: string; fontSize?: number; styleSlot?: string; children?: Spec[] }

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

    /** 1080 設計單位＝375 css px（直拿的寬、橫拿的高） */
    const CSS = 375 / 1080;
    const popups = ['scout-panel-main', 'quick-sortie-main'].flatMap((f) => [`${f}.json`, `${f}.portrait.json`]);

    suite.test('偵查窗、出征模式窗：按鈕 44 css px 以上，兄弟元件都在卡片內', () => {
        for (const file of popups) {
            const n = nodes(file);
            const card = n.get('scoutCard') ?? n.get('quickSortieCard') ?? n.get('QuickSortieCard')!;
            assert.isTrue(!!card, file);
            for (const c of card.children ?? []) {
                const w = c.widget ?? {};
                if (c.type === 'button') assert.isTrue(c.height! * CSS >= 44, `${file} ${c.name}`);
                if (c.width && !w.hCenter) assert.isTrue((w.left ?? w.right ?? 0) + c.width <= card.width!, `${file} ${c.name} 超寬`);
                if (c.height) assert.isTrue((w.top ?? w.bottom ?? 0) + c.height <= card.height!, `${file} ${c.name} 超高`);
            }
        }
    });

    suite.test('偵查窗、出征模式窗：字級 14 css px 以上', () => {
        for (const file of popups) for (const n of nodes(file).values()) {
            if (n.fontSize) assert.isTrue(n.fontSize * CSS >= 14, `${file} ${n.name} ${n.fontSize}`);
            else if (n.type === 'label') assert.isTrue(/label\.(title|button)\.portrait$/.test(n.styleSlot ?? ''), `${file} ${n.name} 沒有指定字級`);
        }
    });

    suite.test('偵查窗橫版：四格、說明、補戰法列、底部按鈕上下不重疊', () => {
        const n = nodes('scout-panel-main.json');
        const bottom = (id: string): number => n.get(id)!.widget!.top + n.get(id)!.height!;
        assert.isTrue(bottom('scoutEnemyBlock') <= n.get('scoutRiskBlock')!.widget!.top);
        assert.isTrue(bottom('scoutLoadoutBlock') <= n.get('scoutLoadoutHelp')!.widget!.top);
        assert.isTrue(bottom('scoutLoadoutHelp') <= n.get('btnScoutAutofill')!.widget!.top);
        const sortie = n.get('btnScoutSortie')!;
        assert.isTrue(bottom('btnScoutAutofill') <= n.get('scoutCard')!.height! - sortie.widget!.bottom - sortie.height!);
    });

    suite.test('俘虜窗：橫版主鈕 44 css px 以上，直版主鈕置中，右上數字離開角花', () => {
        assert.isTrue(nodes('prisoner-disposal-main.json').get('btnDispPrimary')!.height! * CSS >= 44);
        const p = nodes('prisoner-disposal-main.portrait.json');
        const main = p.get('btnDispPrimary')!.widget!;
        assert.equals(main.left, main.right);
        const second = p.get('btnDispSecondary')!;
        assert.isTrue(second.widget!.left + second.width! < main.left);
        for (const file of ['prisoner-disposal-main.json', 'prisoner-disposal-main.portrait.json']) {
            for (const id of ['dispGold', 'dispTroops']) assert.isTrue(nodes(file).get(id)!.widget!.right * CSS >= 20, `${file} ${id}`);
        }
    });

    suite.test('俘虜窗：返回鍵 44 css px 以上且在標題列內；選項說明 12 css px 以上、容得下兩行且不出格', () => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const fs = require('fs') as typeof import('fs');
        const skin = JSON.parse(fs.readFileSync(`${__dirname}/../assets/resources/ui-spec/skins/prisoner-disposal-screen.skin.json`, 'utf8'));
        const style = skin.slots['pow2.label.optSub'];
        assert.isTrue(style.fontSize * CSS >= 12);
        for (const file of ['prisoner-disposal-main.json', 'prisoner-disposal-main.portrait.json']) {
            const n = nodes(file);
            const back = n.get('btnDispBack')!;
            assert.isTrue(back.height! * CSS >= 44 && back.widget!.top + back.height! <= n.get('dispHeader')!.height!, `${file} 返回鍵`);
            assert.equals(n.get('dispHeader')!.height, n.get('dispContent')!.widget!.top);
            for (const name of ['Persuade', 'Recruit', 'Imprison', 'Release']) {
                const title = n.get(`opt${name}Title`)!;
                const sub = n.get(`opt${name}Sub`)!;
                assert.isTrue(sub.height! >= style.lineHeight * 2 && title.widget!.top + title.height! <= sub.widget!.top, `${file} ${name}`);
                assert.isTrue(sub.widget!.top + sub.height! <= n.get(`btnOpt${name}`)!.height!, `${file} ${name} 出格`);
            }
        }
    });

    return suite;
}
