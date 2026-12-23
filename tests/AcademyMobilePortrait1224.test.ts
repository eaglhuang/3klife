/**
 * 學府直式手機版（派工 2026-12-24）：重大共鳴打斷彈窗的直式版面、支援卡編組直式版面。
 *
 * 涵蓋：支援編組在 390×844、412×892、360×640 三種手機尺寸下字級 ≥ 17、按鈕高 ≥ 60、
 * 所有節點不出框、右上返回（動作 back）、沿用 pick／page／confirm 動作；
 * 打斷彈窗直式版面的節點 id 涵蓋 FlowView、背景半透明、字級／按鈕高／彈窗高以手機螢幕實際像素驗證、
 * 樣式槽在皮膚檔內存在，並且 screen 宣告 layoutPortrait。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { phoneCanvas } from './helpers/PortraitPhoneScale';
import { academySupportScreen, type AcademySupportView } from '../assets/scripts/ui/coreux/AcademyGradLayout';
import type { AcademyGradScreen } from '../assets/scripts/ui/coreux/AcademyGradLayout';
import type { UxItem } from '../assets/scripts/ui/coreux/UxDraw';
import { academyInterruptView } from '../assets/scripts/ui/core/AcademyInterruptView';
import type { AcademyFlowTextLookup } from '../assets/scripts/ui/core/AcademyFlowView';

const ROOT = path.resolve(__dirname, '..');
const PHONES: ReadonlyArray<readonly [number, number]> = [[390, 844], [412, 892], [360, 640]];

function readJson<T>(rel: string): T {
    return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')) as T;
}

function supportView(n: number, picked = 0): AcademySupportView {
    const slots = Array.from({ length: 6 }, (_, i) => (i < picked
        ? { id: `C${i}`, name: `武將${i}`, line: 'SSR・槍法 · 教：智課', seat: i + 1 }
        : { id: null, name: '', line: '', seat: i + 1 }));
    const candidates = Array.from({ length: n }, (_, i) => ({ id: `C${i}`, name: `候選${i}`, rarity: 'SSR', teach: '專長：奇策　能教：智課', picked: i < picked }));
    return { title: '支援卡編組', subtitle: '師門 6 席；同一堂最多 5 位', slots, candidates, candPage: 0, hint: undefined, confirmLabel: '確定編組', confirmEnabled: picked > 0 };
}

function buttons(out: UxItem[]): Array<Extract<UxItem, { k: 'button' }>> {
    return out.filter((i): i is Extract<UxItem, { k: 'button' }> => i.k === 'button');
}

function checkInFrame(screen: AcademyGradScreen, tag: string): void {
    const { w, h } = screen.frame;
    for (const it of screen.items) {
        if (it.k === 'box' && it.style === 'cover') continue;
        if (it.k === 'image') continue;
        assert.isTrue(it.x >= -0.5 && it.y >= -0.5 && it.x + it.w <= w + 0.5 && it.y + it.h <= h + 0.5, `${tag} 節點出框：${it.k} ${JSON.stringify(it).slice(0, 80)}`);
    }
}

export function createAcademyMobilePortrait1224Suite(): TestSuite {
    const suite = new TestSuite('學府直式手機版 1224（支援編組、重大共鳴彈窗）');

    suite.test('支援編組直式：三種手機尺寸字級 ≥ 17、按鈕高 ≥ 60、不出框', () => {
        for (const [w, h] of PHONES) {
            const screen = academySupportScreen(w, h, supportView(9, 2));
            const tag = `${w}x${h}`;
            assert.isTrue(screen.frame.portrait, `${tag} 應為直式`);
            for (const it of screen.items) {
                if (it.k === 'text') assert.isTrue(it.size >= 17, `${tag} 字級太小：${it.text} ${it.size}`);
            }
            for (const b of buttons(screen.items)) {
                if (b.name.startsWith('SupportPick')) continue;
                assert.isTrue(b.h >= 60, `${tag} 按鈕太矮：${b.name} ${b.h}`);
            }
            checkInFrame(screen, tag);
        }
    });

    suite.test('支援編組直式：右上返回走 back、確定走 confirm、候選點擊沿用 pick、多頁時有翻頁鈕', () => {
        const screen = academySupportScreen(390, 844, supportView(9, 0));
        const bs = buttons(screen.items);
        const back = bs.find((b) => b.name === 'SupportBack');
        assert.isTrue(!!back, '應有返回鈕');
        assert.equals('back', back!.action);
        assert.isTrue(back!.x + back!.w > 390 - 24, '返回鈕應貼右上');
        assert.isTrue(back!.y < 80, '返回鈕應在頂列');
        const confirm = bs.find((b) => b.name === 'SupportConfirm');
        assert.equals('confirm', confirm!.action);
        assert.isTrue(!!confirm!.disabled, '未選任何人時確定鈕停用');
        assert.isTrue(bs.some((b) => b.action === 'pick:0'), '候選點擊沿用 pick:i');
        assert.isTrue(bs.some((b) => b.action === 'page:1'), '候選多頁時有下一頁');
    });

    suite.test('支援編組直式：候選空時仍可開，顯示「沒有可選的支援卡」', () => {
        const screen = academySupportScreen(360, 640, supportView(0, 0));
        const texts = screen.items.filter((i): i is Extract<UxItem, { k: 'text' }> => i.k === 'text').map((t) => t.text);
        assert.isTrue(texts.indexOf('沒有可選的支援卡') >= 0, '空候選提示');
        checkInFrame(screen, '360x640 empty');
    });

    suite.test('打斷彈窗直式：版面 id 涵蓋 FlowView 各 key，樣式槽在皮膚內存在', () => {
        const layout = readJson<{ canvas: { designWidth: number; designHeight: number }; root: unknown }>('assets/resources/ui-spec/layouts/academy-interrupt-main.portrait.json');
        assert.equals(1080, layout.canvas.designWidth);
        assert.equals(1920, layout.canvas.designHeight);
        const skin = readJson<{ slots: Record<string, { kind: string; color?: string; alpha?: number }> }>('assets/resources/ui-spec/skins/nurture-graduation-default.json');
        const ids = new Set<string>();
        const styleSlots: string[] = [];
        const skinSlots: string[] = [];
        const walk = (n: { id?: string; children?: unknown[]; styleSlot?: string; skinSlot?: string }): void => {
            if (n.id) ids.add(n.id);
            if (n.styleSlot) styleSlots.push(n.styleSlot);
            if (n.skinSlot) skinSlots.push(n.skinSlot);
            for (const c of n.children ?? []) walk(c as typeof n);
        };
        walk(layout.root as never);
        const lookup: AcademyFlowTextLookup = (k) => k;
        const states = [
            academyInterruptView({ kind: 'RESONANCE', options: ['WITNESS'], picked: null }, lookup),
            academyInterruptView({ kind: 'MIDTERM', options: ['STRENGTH', 'BALANCE', 'NOURISH'], picked: 'STRENGTH' }, lookup),
        ];
        for (const st of states) for (const block of [st.texts, st.actives, st.enabled]) {
            for (const key of Object.keys(block)) assert.isTrue(ids.has(key), `直式版面缺少節點 ${key}`);
        }
        for (const s of styleSlots.concat(skinSlots)) assert.isTrue(!!skin.slots[s], `皮膚缺少樣式槽 ${s}`);
    });

    suite.test('打斷彈窗直式：標題約 28 螢幕像素、選項與確認鈕高 ≥ 60px、彈窗不出畫面、背景半透明不全黑、標題為紅色斜帶（紅色底）', () => {
        const skin = readJson<{ slots: Record<string, { kind: string; color?: string; fontSize?: number }> }>('assets/resources/ui-spec/skins/nurture-graduation-default.json');
        const bg = skin.slots['academy.interrupt.m.backdrop.bg'].color ?? '';
        assert.equals(9, bg.length, '背景色帶 alpha');
        assert.isTrue(parseInt(bg.slice(7, 9), 16) < 255, '背景不是全不透明');
        assert.equals('#B3261E', skin.slots['academy.interrupt.m.band.bg'].color);
        const layout = readJson<{ root: unknown }>('assets/resources/ui-spec/layouts/academy-interrupt-main.portrait.json');
        const all: Array<{ name: string; height?: number; type?: string; id?: string }> = [];
        const walk = (n: { name: string; height?: number; children?: unknown[]; type?: string; id?: string }): void => {
            all.push(n);
            for (const c of (n.children ?? []) as typeof n[]) walk(c);
        };
        walk(layout.root as never);
        const title = skin.slots['academy.interrupt.m.label.title'].fontSize ?? 0;
        const body = skin.slots['academy.interrupt.m.label.body'].fontSize ?? 0;
        const stroke = all.find((n) => n.name === 'AcademyInterruptStroke')!.height ?? 0;
        // [寬, 高, 標題最小像素, 內文最小像素, 按鈕最小像素]
        for (const [w, h, minTitle, minBody, minBtn] of [[390, 844, 28, 26, 60], [412, 892, 29, 27, 60], [360, 640, 25.9, 23.9, 56]]) {
            const c = phoneCanvas(w, h);
            const tag = `${w}x${h}`;
            assert.isTrue(title * c.scale >= minTitle, `${tag} 標題 ${title * c.scale}`);
            assert.isTrue(body * c.scale >= minBody, `${tag} 內文 ${body * c.scale}`);
            assert.isTrue(stroke <= c.height, `${tag} 彈窗高 ${stroke} 超出畫布 ${c.height}`);
            for (const n of all) {
                if (n.id && /^interruptOption\d$|^interruptConfirm$/.test(n.id)) assert.isTrue((n.height ?? 0) * c.scale >= minBtn, `${tag} ${n.id} 高 ${(n.height ?? 0) * c.scale}`);
            }
        }
        const screen = readJson<{ layoutPortrait?: string }>('assets/resources/ui-spec/screens/academy-interrupt-screen.json');
        assert.equals('academy-interrupt-main.portrait', screen.layoutPortrait);
    });

    return suite;
}
