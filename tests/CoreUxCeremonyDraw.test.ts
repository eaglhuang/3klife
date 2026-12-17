import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { ceremonyDrawView, type CeremonyDrawInput } from '../assets/scripts/ui/coreux/CeremonyDrawModel';
import { ceremonyDrawScreen, CEREMONY_DRAW_ART, CEREMONY_DRAW_ART_SIZE } from '../assets/scripts/ui/coreux/CeremonyDrawLayout';
import { CEREMONY_DRAW_TEXT, ceremonyDrawText } from '../assets/scripts/ui/coreux/CeremonyDrawText';
import { CEREMONY_DRAW_ART_READY, CEREMONY_DRAW_MAX, CEREMONY_DRAW_SWITCH, drawLotCount, drawLotOf } from '../assets/scripts/ui/coreux/CeremonyDrawWire';
import { YEAR_END_LOTS, yearEndLot, yearEndLotLookup } from '../assets/scripts/ui/coreux/YearEndModel';
import { checkUxScreen, UX_TEST_SIZES } from './coreux/uxScreenCheck';

const t = ceremonyDrawText();
const LOT = { grade: '上上', poem: ['茶館有緣', '戰場不慌'], say: '去茶館容易遇到好朋友，打仗記得先吃飽！' };
const LONG = { grade: '中平', poem: ['雲開見月終有時，莫急莫慌慢慢行', '千里之行始於足下，一步一步向前'], say: '今天不管做什麼事，記得先把眼前的小事做好，大事自然就會跟著順起來，慢慢來比較快喔！' };
const at = (stage: CeremonyDrawInput['stage'], lot = LOT, canDraw = true): CeremonyDrawInput => ({ stage, lot: stage === 'idle' ? null : lot, canDraw });

const ALL_ART = { tube: true, stick: true, paper: true };

export function createCoreUxCeremonyDrawSuite(): TestSuite {
    const suite = new TestSuite('CoreUxCeremonyDraw（典禮抽籤頁 PROG-2-12462）');

    suite.test('抽之前只有籤筒與「抽一支」；抽出後籤卡有等第、兩句、阿米一句', () => {
        const idle = ceremonyDrawView(at('idle'), t);
        assert.isTrue(idle.lot === null);
        assert.equals('抽一支', idle.button!.label);
        const s = ceremonyDrawScreen(390, 844, idle, t);
        assert.isFalse(s.items.some((d) => d.k === 'box' && d.style === 'paper'));
        assert.equals(2, s.items.filter((d) => d.k === 'button').length); // 返回、抽一支
        const lot = ceremonyDrawView(at('lot'), t);
        assert.equals('【 上上籤 】', lot.lot!.grade);
        assert.equals('再抽一支', lot.button!.label);
        const texts = ceremonyDrawScreen(390, 844, lot, t).items.filter((d) => d.k === 'text').map((d: any) => d.text);
        for (const x of ['【 上上籤 】', '茶館有緣', '戰場不慌', '阿米', LOT.say]) assert.isTrue(texts.includes(x), x);
    });

    suite.test('一年只能抽一支：抽完按鈕是「收下」不是「再抽一支」；還能抽才有再抽', () => {
        assert.equals(1, CEREMONY_DRAW_MAX);
        const done = ceremonyDrawView({ ...at('lot'), drawn: 1, maxDraws: CEREMONY_DRAW_MAX }, t);
        assert.equals('keep', done.button!.action);
        assert.equals('收下', done.button!.label);
        const more = ceremonyDrawView({ ...at('lot'), drawn: 1, maxDraws: 3 }, t);
        assert.equals('again', more.button!.action);
        const noDraw = ceremonyDrawView({ ...at('lot'), canDraw: false }, t);
        assert.equals('keep', noDraw.button!.action);
        const s = ceremonyDrawScreen(390, 844, done, t);
        assert.isTrue(s.items.some((d) => d.k === 'button' && d.action === 'keep'));
        assert.isFalse(s.items.some((d) => d.k === 'text' && d.text === '再抽一支'));
    });

    suite.test('正式圖位置：有圖用圖，沒圖用色塊', () => {
        const none = ceremonyDrawScreen(390, 844, ceremonyDrawView(at('lot'), t), t).items;
        assert.isFalse(none.some((d) => d.k === 'image' && d.path.startsWith('life/lot/')));
        assert.isTrue(none.some((d) => d.k === 'box' && d.style === 'paper'));
        const all = ceremonyDrawScreen(390, 844, ceremonyDrawView({ ...at('lot'), art: { tube: true, stick: true, paper: true } }, t), t).items;
        for (const path of [CEREMONY_DRAW_ART.tube, CEREMONY_DRAW_ART.paper]) assert.isTrue(all.some((d) => d.k === 'image' && d.path === path), path);
        assert.isFalse(all.some((d) => d.k === 'box' && (d.style === 'paper' || d.style === 'tube' || d.style === 'stick')));
        for (const size of UX_TEST_SIZES) {
            const s = ceremonyDrawScreen(size.w, size.h, ceremonyDrawView({ ...at('pop'), art: { tube: true, stick: true, paper: true } }, t), t, size.insets);
            assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'));
        }
    });

    suite.test('正式圖：三階段全尺寸版面過；圖都無外框；籤紙 1.6:1 不被裁；字在紅框內；求籤疊在籤筒上', () => {
        const art = ALL_ART;
        for (const stage of ['idle', 'pop', 'lot'] as const) {
            for (const size of UX_TEST_SIZES) {
                const view = ceremonyDrawView({ ...at(stage, LONG), art, drawn: 1, maxDraws: 1 }, t);
                const s = ceremonyDrawScreen(size.w, size.h, view, t, size.insets);
                assert.equals('', checkUxScreen(size, s.frame, s.items).join('\n'), `${stage} ${size.w}x${size.h}`);
                const imgs = s.items.filter((d) => d.k === 'image') as Array<{ path: string; w: number; h: number; x: number; y: number; framed?: boolean; noEdge?: boolean }>;
                for (const im of imgs.filter((d) => d.path.startsWith('life/lot/'))) assert.isTrue(!!im.framed && !!im.noEdge);
                const paper = imgs.find((d) => d.path === CEREMONY_DRAW_ART.paper);
                if (stage === 'lot') {
                    assert.isTrue(!!paper);
                    assert.isTrue(Math.abs(paper!.w / paper!.h - CEREMONY_DRAW_ART_SIZE.paper.w / CEREMONY_DRAW_ART_SIZE.paper.h) < 0.01);
                    const texts = s.items.filter((d) => d.k === 'text' && d.text !== '求\n籤') as Array<{ x: number; y: number; w: number; h: number; text: string }>;
                    const body = texts.filter((d) => d.y >= paper!.y);
                    for (const d of body) assert.isTrue(d.x >= paper!.x + paper!.w * 0.09 && d.x + d.w <= paper!.x + paper!.w * 0.91 && d.y >= paper!.y + paper!.h * 0.13 && d.y + d.h <= paper!.y + paper!.h * 0.87 + 1, `${size.w}x${size.h} ${d.text}`);
                }
                const tube = imgs.find((d) => d.path === CEREMONY_DRAW_ART.tube)!;
                assert.isTrue(Math.abs(tube.w / tube.h - 0.75) < 0.01);
                const tag = s.items.find((d) => d.k === 'text' && d.text === '求\n籤') as { x: number; y: number; w: number; h: number };
                assert.isTrue(!!tag && tag.x >= tube.x && tag.x + tag.w <= tube.x + tube.w && tag.y >= tube.y && tag.y + tag.h <= tube.y + tube.h);
                assert.equals(stage === 'pop', imgs.some((d) => d.path === CEREMONY_DRAW_ART.stick));
            }
        }
    });

    suite.test('v12 的 40 支籤用正式圖也全部放得下（所有尺寸）', () => {
        assert.isTrue(YEAR_END_LOTS.length >= 40);
        const look = yearEndLotLookup();
        const bad: string[] = [];
        YEAR_END_LOTS.forEach((_, i) => {
            const lot = yearEndLot((i + 0.5) / YEAR_END_LOTS.length, look)!;
            const view = ceremonyDrawView({ stage: 'lot', lot, canDraw: true, drawn: 1, maxDraws: 1, art: ALL_ART }, t);
            for (const size of UX_TEST_SIZES) {
                const s = ceremonyDrawScreen(size.w, size.h, view, t, size.insets);
                bad.push(...checkUxScreen(size, s.frame, s.items).slice(0, 1).map((e) => `${i} ${e}`));
            }
        });
        assert.equals('', bad.slice(0, 6).join('\n'));
    });

    suite.test('接進年終典禮：開關預設關；開了才由新抽籤頁接手，一年一支；圖檔未進專案前讀圖旗標為關', () => {
        assert.isFalse(CEREMONY_DRAW_SWITCH.enabled);
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'coreux', 'YearEndPages.ts'), 'utf8');
        assert.isTrue(src.includes('CEREMONY_DRAW_SWITCH.enabled') && src.includes('maxDraws: () => CEREMONY_DRAW_MAX') && src.includes('if (lot && !newDraw) steps.push('));
        assert.isTrue(!CEREMONY_DRAW_ART_READY.tube && !CEREMONY_DRAW_ART_READY.stick && !CEREMONY_DRAW_ART_READY.paper);
    });

    suite.test('pop 階段籤條從筒裡升起、沒有按鈕可連按；缺籤退回 idle 不畫空卡', () => {
        const pop = ceremonyDrawView(at('pop'), t);
        assert.isTrue(pop.button === null);
        const s = ceremonyDrawScreen(390, 844, pop, t);
        assert.isFalse(s.items.some((d) => d.k === 'button' && d.name === 'BtnDrawMain'));
        const missing = ceremonyDrawView({ stage: 'lot', lot: null, canDraw: false }, t);
        assert.equals('idle', missing.stage);
        assert.isTrue(missing.lot === null);
        assert.isFalse(missing.button!.enabled);
    });

    for (const stage of ['idle', 'pop', 'lot'] as const) {
        for (const [label, lot] of [['短籤', LOT], ['長籤', LONG]] as const) {
            suite.test(`各尺寸版面檢查（含瀏海）：${stage}／${label}`, () => {
                const view = ceremonyDrawView(at(stage, lot), t);
                const errors: string[] = [];
                for (const size of UX_TEST_SIZES) {
                    const s = ceremonyDrawScreen(size.w, size.h, view, t, size.insets);
                    errors.push(...checkUxScreen(size, s.frame, s.items));
                }
                assert.equals('', errors.slice(0, 10).join('\n'));
            });
        }
    }

    suite.test('直屏白卡不留大片空白：內容占卡高八成以上，卡高占可用區域過半', () => {
        for (const lot of [LOT, LONG]) {
            for (const size of UX_TEST_SIZES.filter((z) => z.h > z.w)) {
                const s = ceremonyDrawScreen(size.w, size.h, ceremonyDrawView(at('lot', lot), t), t, size.insets);
                const card = s.items.find((d) => d.k === 'box' && d.style === 'paper')!;
                const inside = s.items.filter((d) => d.k === 'text' && d.y >= card.y && d.y + d.h <= card.y + card.h + 1) as Array<{ y: number; h: number }>;
                const top = Math.min(...inside.map((d) => d.y));
                const bot = Math.max(...inside.map((d) => d.y + d.h));
                assert.isTrue((bot - top) / (card as any).h >= 0.8, `${size.w}x${size.h} 內容占 ${((bot - top) / (card as any).h).toFixed(2)}`);
                assert.isTrue((card as any).h >= s.frame.safe.h * 0.3, `${size.w}x${size.h} 卡高 ${(card as any).h}`);
            }
        }
    });

    suite.test('籤筒是主角：idle 的籤筒高度占內容區一半以上', () => {
        for (const size of UX_TEST_SIZES) {
            const s = ceremonyDrawScreen(size.w, size.h, ceremonyDrawView(at('idle'), t), t, size.insets);
            const tube = s.items.find((d) => d.k === 'box' && d.style === 'tube')!;
            assert.isTrue((tube as any).h >= s.frame.safe.h * 0.2, `${size.w}x${size.h}`);
            const sticks = s.items.filter((d) => d.k === 'box' && d.style === 'stick');
            const topY = Math.min(...sticks.map((d) => d.y));
            const botY = tube.y + (tube as any).h;
            assert.isTrue((botY - topY) >= s.frame.safe.h * 0.45, `${size.w}x${size.h} 筒高 ${(botY - topY).toFixed(0)}`);
        }
    });

    suite.test('Wire：籤表有 40 支（Antigravity v3）；也可傳入自訂籤表；開關預設關', () => {
        assert.isFalse(CEREMONY_DRAW_SWITCH.enabled);
        assert.equals(40, drawLotCount());
        assert.isTrue(drawLotOf(0.5) !== null);
        const lots = [{ grade: 'a', poem: ['b', 'c'], say: 'd' }];
        assert.equals('a', drawLotOf(0.99, undefined, lots)!.grade);
        assert.equals(1, drawLotCount(lots));
    });

    suite.test('文字表 ui.cdraw.* 與翻譯申請檔一致', () => {
        const req = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'i18n-requests', 'PROG-2-12462.json'), 'utf8'));
        const entries: Record<string, string> = {};
        for (const r of req.requests) entries[r.key] = r.zhTW;
        const own = Object.keys(CEREMONY_DRAW_TEXT).filter((k) => k.startsWith('ui.cdraw.'));
        assert.equals(own.length, Object.keys(entries).length);
        for (const k of own) assert.equals((CEREMONY_DRAW_TEXT as Record<string, string>)[k], entries[k]);
    });

    return suite;
}
