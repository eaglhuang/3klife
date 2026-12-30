import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { drawResultScreen } from '../assets/scripts/ui/coreux/DrawResultLayout';
import { DRAW_RESULT_SWITCH, firstDetail, stepDetail, type DrawResultCard, type DrawResultInput } from '../assets/scripts/ui/coreux/DrawResultModel';
import { drawResultText } from '../assets/scripts/ui/coreux/DrawResultText';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = drawResultText();
const card = (i: number): DrawResultCard => ({
    id: `g${i}`, name: ['趙雲', '諸葛孔明', '于禁'][i % 3], courtesy: i % 2 ? '文遠' : '', rarity: ['UR', 'SSR', 'SR', 'R', 'N'][i % 5], stars: (i % 5) + 1,
    badge: i % 4 ? 'new' : 'dup', badgeLabel: i % 4 ? '新' : '重複', line: '在下趙雲，字子龍。往後有危險的差事，先想到我就對了。', os: i % 2 ? '' : '本人比課本插圖還帥，先冷靜，別盯著看。',
});
const input = (n: number, more: Partial<DrawResultInput> = {}): DrawResultInput => ({
    title: '招募結果', sub: '新武將 7 位　重複 3 位', cards: Array.from({ length: n }, (_, i) => card(i)), back: '回大廳', keep: '收下',
    again: { label: '再抽十連', cost: '花 12800｜剩 36000' }, notice: '', noticeButton: '', ...more,
});
const buttons = (items: readonly UxItem[]) => items.filter((d): d is Extract<UxItem, { k: 'button' }> => d.k === 'button');

function makePage(log: string[]) {
    const { DrawResultPage } = require('../assets/scripts/ui/coreux/DrawResultPage');
    const page = Object.create(DrawResultPage.prototype);
    page._t = t;
    page._page = { node: { active: true, isValid: true }, show() { }, hide() { log.push('hide'); }, render() { } };
    const on = (name: string) => () => { log.push(name); };
    return { page, handlers: { onLobby: on('lobby'), onKeep: on('keep'), onAgain: on('again'), onStarUp: on('starUp'), onDetail: (i: number) => { log.push(`detail${i}`); } } };
}

export function createCoreUxDrawResultSuite(): TestSuite {
    const suite = new TestSuite('CoreUxDrawResult（抽將結果新版型 PROG-2-12471）');

    suite.test('開關預設關；共用流程由開關決定走哪一頁', () => {
        assert.isFalse(DRAW_RESULT_SWITCH.enabled);
        const src = fs.readFileSync(path.join(__dirname, '../assets/scripts/ui/core/GachaFlowCoordinator.ts'), 'utf8');
        assert.isTrue(/if \(DRAW_RESULT_SWITCH\.enabled\) \{ await this\._openDrawPage\(/.test(src));
    });

    suite.test('十連直屏 2 欄 5 列、橫屏 5 欄 2 列，十張都在且有新／重複標記', () => {
        for (const [w, h, cols] of [[390, 844, 2], [1920, 886, 5]]) {
            const { items } = drawResultScreen(w, h, input(10), null, t);
            const cards = buttons(items).filter((b) => b.action.startsWith('open:'));
            assert.equals(10, cards.length);
            assert.equals(cols, new Set(cards.map((c) => Math.round(c.x))).size);
            assert.equals(10, items.filter((d) => d.k === 'text' && (d.text === '新' || d.text === '重複')).length);
        }
    });

    suite.test('不能再抽時只留收下；宿命池沒有回大廳', () => {
        const names = buttons(drawResultScreen(390, 844, input(10, { again: null, back: null }), null, t).items).map((b) => b.action).filter((a) => !a.startsWith('open:'));
        assert.equals('keep', names.join());
    });

    suite.test('點卡進詳情、前後相接、回結果；單抽直接看詳情且返回＝回大廳', () => {
        assert.equals(null, firstDetail(10));
        assert.equals(0, firstDetail(1));
        assert.equals(9, stepDetail(0, -1, 10));
        const log: string[] = [];
        const { page, handlers } = makePage(log);
        page.open(input(10), handlers);
        ['open:3', 'step:1', 'back'].forEach((a) => page.act(a));
        assert.equals(null, page.detail);
        ['back', 'again', 'keep', 'starUp'].forEach((a) => page.act(a));
        assert.equals('detail3,detail4,lobby,again,keep', log.join());
        log.length = 0;
        page.open(input(1, { again: null, notice: '升星了', noticeButton: '看升星' }), handlers);
        ['again', 'starUp', 'back'].forEach((a) => page.act(a));
        assert.equals('detail0,starUp,lobby', log.join());
    });

    suite.test('各種螢幕不出界、不重疊、字與按鈕夠大', () => {
        const up = { notice: '于禁、諸葛孔明、趙雲重複了，自動升到二星。', noticeButton: '看升星' };
        const states: [DrawResultInput, number | null][] = [
            [input(10), null], [input(10, up), null], [input(10, { back: null, title: '宿命名將（第 3 次重轉）', again: { label: '免費重轉', cost: '' }, keep: '全部收下' }), null],
            [input(10, { again: null }), null], [input(3), null], [input(10), 0], [input(10), 1], [input(1), 0], [input(1, up), 0], [input(1, { again: null }), 0],
        ];
        const errors: string[] = [];
        for (const size of UX_TEST_SIZES) states.forEach(([v, d], i) => {
            const { frame, items } = drawResultScreen(size.w, size.h, v, d, t, size.insets);
            errors.push(...checkUxScreen(size, frame, items).map((e) => `[${i}] ${e}`));
        });
        assert.equals('', errors.slice(0, 12).join('\n'));
    });
    return suite;
}
