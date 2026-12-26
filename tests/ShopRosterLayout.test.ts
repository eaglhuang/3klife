/**
 * ShopRosterLayout.test.ts — 店門「這裡有誰」清單版面（PROG-2-12457 第三批）：橫直屏無溢出、沒人時不留空白頁
 */
import { assert, TestSuite } from './TestRunner';
import { checkUxScreen } from './coreux/uxScreenCheck';
import * as fs from 'fs';
import * as path from 'path';
import { SHOP_ROSTER_PLAY_ICON, shopRosterScreen, shopRosterPlayIcon, type ShopRosterDirect, type ShopRosterView } from '../assets/scripts/ui/coreux/ShopRosterLayout';
import { uxTextWidth } from '../assets/scripts/ui/coreux/UxDraw';

const BASE: Omit<ShopRosterView, 'rows'> = {
    bg: 'life/scenes/mkt_teahouse/texture', shopName: '茶館', sub: '店裡有 3 位', keeperLine: '', keeperSurname: '王',
    more: (n) => `還有 ${n} 位`, idle: '在店裡閒坐', enterLabel: '進去', leaveLabel: '離開',
};
const MANY = Array.from({ length: 12 }, (_, i) => ({ id: `g${i}`, name: `武將${i}`, activity: '喝茶，看街上來往的行人' }));

export function createShopRosterLayoutSuite(): TestSuite {
    const suite = new TestSuite('ShopRosterLayout（店門清單版面；PROG-2-12457）');

    suite.test('橫屏、直屏、有人與沒人，版面都無溢出', () => {
        const sizes = [{ w: 1920, h: 886 }, { w: 390, h: 844 }];
        const views: ShopRosterView[] = [
            { ...BASE, rows: [{ id: 'a', name: '關羽', activity: '喝茶' }, { id: 'b', name: '張飛', activity: null }] },
            { ...BASE, sub: '店裡沒人', rows: [], keeperLine: '店主：正在擦桌、換新茶葉' },
            { ...BASE, rows: MANY },
        ];
        for (const s of sizes) for (const v of views) {
            const { frame, items } = shopRosterScreen(s.w, s.h, v);
            const errors = checkUxScreen({ w: s.w, h: s.h }, frame, items);
            assert.isTrue(errors.length === 0, errors.join('; '));
        }
    });

    suite.test('全身小人最多 5 位，站在清單框與按鈕之外（直橫屏）', () => {
        const figures = Array.from({ length: 7 }, (_, i) => ({ path: `sprites/generals/chibi/g${i}_chibi`, action: `person:g${i}` }));
        for (const s of [{ w: 1920, h: 886 }, { w: 390, h: 844 }, { w: 360, h: 640 }]) for (const rows of [MANY.slice(0, 2), MANY]) {
            const { frame, items } = shopRosterScreen(s.w, s.h, { ...BASE, rows, figures });
            const errors = checkUxScreen({ w: s.w, h: s.h }, frame, items);
            assert.isTrue(errors.length === 0, errors.join('; '));
            const figs = items.filter((i) => i.k === 'image' && (i as { path: string }).path.indexOf('/chibi/') >= 0);
            assert.isTrue(figs.length === 5, `${s.w}x${s.h} 小人 ${figs.length}`);
            const blockers = items.filter((i) => i.k === 'button' || (i.k === 'box' && (i as { style: string }).style === 'panel'));
            for (const f of figs) for (const b of blockers) {
                assert.isTrue(f.x + f.w <= b.x || b.x + b.w <= f.x || f.y + f.h <= b.y || b.y + b.h <= f.y, `${s.w}x${s.h} 小人蓋到清單或按鈕`);
            }
        }
    });

    suite.test('人多時列不完，最後一行寫還有幾位，且沒人時店主那句放在列裡', () => {
        const { items } = shopRosterScreen(390, 844, { ...BASE, rows: MANY });
        const more = items.some((i) => i.k === 'text' && /還有 \d+ 位/.test((i as { text: string }).text));
        assert.isTrue(more);
        assert.isTrue(items.filter((i) => i.k === 'head').every((i) => (i as { square?: boolean }).square === true));
        const empty = shopRosterScreen(390, 844, { ...BASE, sub: '店裡沒人', rows: [], keeperLine: '店主：正在擦桌、換新茶葉' });
        assert.isTrue(empty.items.some((i) => i.k === 'text' && (i as { text: string }).text === '店主：正在擦桌、換新茶葉'));
        assert.isTrue(!empty.items.some((i) => i.k === 'button' && (i as { label?: string }).label === '離開' && (i as { name: string }).name !== 'BtnRosterLeave'));
    });

    return suite;
}

/** 直接兩顆按鈕版（店門頁底部）：兩顆左右、一顆寬滿、關閉鈕；CSS px = 畫布短邊 ÷ 390 */
const CANVAS = [{ w: 1080, h: 2337 }, { w: 390, h: 844 }, { w: 1688, h: 780 }, { w: 1920, h: 887 }];
const DIRECT2: Partial<ShopRosterView> = { direct: [{ action: 'entry:0', label: '進店玩一次', icon: 'life/skill-art/smithing' }, { action: 'entry:1', label: '進店看看', icon: 'life/scenes/mkt_smithy' }], closeLabel: '關閉' };
const DIRECT1: Partial<ShopRosterView> = { direct: [{ action: 'entry:0', label: '進去', icon: 'life/scenes/mkt_smithy' }], closeLabel: '關閉' };

export function createShopRosterDirectSuite(): TestSuite {
    const suite = new TestSuite('ShopRosterLayout（店門頁直接兩顆大按鈕）');

    suite.test('兩顆與一顆版面都無溢出（直式、橫式、轉向兩種有人與沒人）', () => {
        const views: ShopRosterView[] = [
            { ...BASE, ...DIRECT2, rows: [{ id: 'a', name: '關羽', activity: '喝茶' }, { id: 'b', name: '張飛', activity: null }] } as ShopRosterView,
            { ...BASE, ...DIRECT1, sub: '店裡沒人', rows: [], keeperLine: '店主：正在擦桌' } as ShopRosterView,
            { ...BASE, ...DIRECT2, rows: MANY } as ShopRosterView,
        ];
        for (const s of CANVAS) for (const v of views) {
            const { frame, items } = shopRosterScreen(s.w, s.h, v);
            const errors = checkUxScreen({ w: s.w, h: s.h }, frame, items);
            assert.isTrue(errors.length === 0, `${s.w}x${s.h}: ${errors.join('; ')}`);
        }
    });

    suite.test('按鈕 ≥44 CSS px 高、字 ≥14 CSS px（換算後）；名單至少兩列可見', () => {
        const errs: string[] = [];
        for (const s of CANVAS) {
            const unit = Math.min(s.w, s.h) / 390;
            const { frame, items } = shopRosterScreen(s.w, s.h, { ...BASE, ...DIRECT2, rows: MANY } as ShopRosterView);
            const toCss = (du: number): number => (du * frame.scale) / unit;
            for (const it of items) {
                if (it.k !== 'button' || !/BtnRoster(Hero\d|Extra\d|Close)/.test((it as { name: string }).name)) continue;
                const b = it as { name: string; h: number; size: number };
                if (toCss(b.h) < 44 - 1e-6) errs.push(`${s.w}x${s.h} ${b.name} 高 ${toCss(b.h).toFixed(1)}`);
                if (toCss(b.size) < 14 - 1e-6) errs.push(`${s.w}x${s.h} ${b.name} 字 ${toCss(b.size).toFixed(1)}`);
            }
            const heads = items.filter((i) => i.k === 'head').length;
            if (heads < 2) errs.push(`${s.w}x${s.h} 名單只露 ${heads} 列`);
        }
        assert.equals('', errs.slice(0, 5).join(' | '));
    });

    suite.test('兩顆左右並排；一顆寬滿；都有關閉鈕', () => {
        const two = shopRosterScreen(390, 844, { ...BASE, ...DIRECT2, rows: [] } as ShopRosterView).items
            .filter((i) => i.k === 'button') as { name: string; x: number; w: number; y: number }[];
        const play = two.find((b) => b.name === 'BtnRosterHero0')!;
        const look = two.find((b) => b.name === 'BtnRosterHero1')!;
        assert.isTrue(!!play && !!look && two.some((b) => b.name === 'BtnRosterClose'), '兩顆加關閉');
        assert.isTrue(play.x + play.w <= look.x + 1e-6 && Math.abs(play.y - look.y) < 1e-6, '左右並排');
        const one = shopRosterScreen(390, 844, { ...BASE, ...DIRECT1, rows: [] } as ShopRosterView).items
            .filter((i) => i.k === 'button') as { name: string; w: number; x: number }[];
        const only = one.find((b) => b.name === 'BtnRosterHero0')!;
        assert.isTrue(!!only && one.filter((b) => b.name.startsWith('BtnRosterHero')).length === 1, '只一顆');
        assert.isTrue(only.w > play.w * 1.5, '一顆寬滿');
    });

    suite.test('按鈕上方有示意圖（framed，與店景同一張或玩法圖示）；圖示檔都存在；名單仍有兩列', () => {
        const { items, frame } = shopRosterScreen(390, 844, { ...BASE, ...DIRECT2, direct: [{ action: 'entry:0', label: '玩', icon: BASE.bg }, { action: 'entry:1', label: '看', icon: BASE.bg }], rows: MANY } as ShopRosterView);
        const imgs = items.filter((i) => i.k === 'image' && (i as { framed?: boolean }).framed === true) as { y: number; h: number; path: string }[];
        assert.equals(2, imgs.length, '兩顆各一張圖');
        const btns = items.filter((i) => i.k === 'button' && /BtnRosterHero\d/.test((i as { name: string }).name)) as { y: number }[];
        for (let i = 0; i < 2; i++) assert.isTrue(imgs[i].y + imgs[i].h <= btns[i].y + 1e-6, '圖在按鈕上方、不重疊');
        assert.isTrue(items.filter((i) => i.k === 'head').length >= 2, '名單至少兩列');
        // 點圖＝同一個 action（圖與字同一顆按鈕的入口）；沒有 action 的圖不會攔觸控
        for (let i = 0; i < 2; i++) assert.equals(btns[i] ? (items.filter((x) => x.k === 'button')[i] as { action: string }).action : '', (imgs[i] as unknown as { action: string }).action, '圖與按鈕同動作');
        assert.equals(0, checkUxScreen({ w: 390, h: 844 }, frame, items).length, '直式不出框');
        for (const ip of Object.values(SHOP_ROSTER_PLAY_ICON)) {
            assert.isTrue(fs.existsSync(path.join(__dirname, '..', 'assets/resources', ip + '.png')), `圖示檔不存在：${ip}`);
        }
        assert.equals(null, shopRosterPlayIcon('mkt_tailor'), '沒有對應圖示的店退回店景');
    });

    suite.test('其他入口（最多 2 顆）與關閉同一列、字不截斷；入口沒有圖', () => {
        const extras = [{ action: 'entry:2', label: '打工' }, { action: 'entry:3', label: '買賣' }];
        for (const s of CANVAS) {
            const { frame, items } = shopRosterScreen(s.w, s.h, { ...BASE, direct: [...(DIRECT2.direct as ShopRosterDirect[]), ...extras], closeLabel: '關閉', rows: [] } as ShopRosterView);
            const unit = Math.min(s.w, s.h) / 390;
            const row = items.filter((i) => i.k === 'button' && /BtnRoster(Extra\d|Close)/.test((i as { name: string }).name)) as { name: string; y: number; w: number; label: string; size: number }[];
            assert.equals(3, row.length, '兩顆入口加關閉');
            assert.equals(1, new Set(row.map((r) => r.y)).size, '同一列');
            for (const r of row) {
                assert.isTrue(uxTextWidth(r.label, r.size) <= r.w + 1e-6, `${s.w}x${s.h} ${r.name} 字截斷`);
            }
            assert.equals(0, checkUxScreen({ w: s.w, h: s.h }, frame, items).length, `${s.w}x${s.h} 不出框`);
        }
    });

    suite.test('接線守衛：UxPainter 只有 action 有值的圖掛觸控，沒有 action 就移除', () => {
        const src = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/coreux/UxPainter.ts'), 'utf8').replace(/\r\n/g, '\n');
        assert.isTrue(src.indexOf('this._setImageTap(slot, !!item.action);') >= 0, '每次 render 依 action 決定');
        assert.isTrue(src.indexOf('if (on && !slot.tapOn) { slot.view.on(Node.EventType.TOUCH_START, slot.down); slot.view.on(Node.EventType.TOUCH_END, slot.tap); slot.view.on(Node.EventType.TOUCH_CANCEL, slot.up); slot.tapOn = true; }') >= 0, '有 action 才掛');
        assert.isTrue(src.indexOf('else if (!on && slot.tapOn) { slot.view.off(Node.EventType.TOUCH_START, slot.down); slot.view.off(Node.EventType.TOUCH_END, slot.tap); slot.view.off(Node.EventType.TOUCH_CANCEL, slot.up); slot.tapOn = false;') >= 0, 'action 沒了就移除');
    });

    suite.test('接線守衛：沒有 direct 時仍是舊的進去／離開；LifeProtoScene 直接跑玩一次與看看', () => {
        const ps = fs.readFileSync(path.join(__dirname, '..', 'assets/scripts/ui/life/cocos/LifeProtoScene.ts'), 'utf8').replace(/\r\n/g, '\n');
        assert.isTrue(ps.indexOf("if (action.indexOf('entry:') === 0) tapList[Number(action.slice(6))]?.();") >= 0, '入口點擊走同一份清單的 onTap');
        assert.isTrue(ps.indexOf("else if (action === 'enter') {") >= 0, '舊進去仍走 rosterBypass');
        assert.isTrue(ps.indexOf('private shopEntryButtons(venueId: string): ShopEntry[] | null {') >= 0, '舊對話框與店門頁共用 shopEntryButtons');
        assert.isTrue(ps.indexOf('shopHasExtraChoices') < 0, '舊的寬條件已拿掉');
        const v = shopRosterScreen(390, 844, { ...BASE, rows: [] } as ShopRosterView).items.map((i) => (i as { name?: string }).name);
        assert.isTrue(v.indexOf('BtnRosterEnter') >= 0 && v.indexOf('BtnRosterLeave') >= 0, '無 direct 時舊按鈕');
    });

    return suite;
}
