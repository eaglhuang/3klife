/**
 * BattlePhoneLayout.test.ts — 手機戰場版面：六種尺寸不重疊、夠大、不出安全區
 */
import { assert, TestSuite } from './TestRunner';
import { battlePhoneLayout, halfLineViewport, PHONE_MAIN_TOUCH, PHONE_MIN_GAP, PHONE_MIN_TOUCH, PHONE_ULT_BOX_H, PHONE_ULT_CIRCLE, phoneTutorialPlan, phoneUnitInfoRect, ultPlateRects, type PhoneInsets, type PhoneRect } from '../assets/scripts/core/systems/BattlePhoneLayout';

const NOTCH_H: PhoneInsets = { left: 47, right: 47, top: 0, bottom: 21 };
const NOTCH_V: PhoneInsets = { left: 0, right: 0, top: 47, bottom: 34 };
const NONE: PhoneInsets = { left: 0, right: 0, top: 0, bottom: 0 };
const SIZES: [number, number, PhoneInsets][] = [
    [844, 390, NOTCH_H], [812, 375, NOTCH_H], [667, 375, NONE],
    [390, 844, NOTCH_V], [375, 812, NOTCH_V], [360, 800, NONE],
    // 網頁版把畫面整個內縮到安全區內，引擎拿到的 iPhone 尺寸
    [750, 369, NONE], [390, 763, NONE],
    // 矮橫拿（瀏覽器列吃掉高度）：兵卡改兩欄
    [892, 319, NONE], [812, 331, NONE],
];
const E = 0.001;
const near = (a: PhoneRect, b: PhoneRect, gap: number): boolean =>
    a.x < b.x + b.w + gap - E && b.x < a.x + a.w + gap - E && a.y < b.y + b.h + gap - E && b.y < a.y + a.h + gap - E;
const inside = (a: PhoneRect, o: PhoneRect): boolean =>
    a.x >= o.x - E && a.y >= o.y - E && a.x + a.w <= o.x + o.w + E && a.y + a.h <= o.y + o.h + E;
const text = (r: PhoneRect | undefined): string => (r ? [r.x, r.y, r.w, r.h].join(',') : 'none');

function checkGroup(tag: string, group: Record<string, PhoneRect>, area: PhoneRect): void {
    const list = Object.entries(group);
    list.forEach(([id, r], i) => {
        assert.isTrue(r.w >= PHONE_MIN_TOUCH - E && r.h >= PHONE_MIN_TOUCH - E, `${tag} ${id} 太小 ${text(r)}`);
        assert.isTrue(inside(r, area), `${tag} ${id} 超出範圍 ${text(r)}`);
        for (const [other, o] of list.slice(i + 1)) assert.isTrue(!near(r, o, PHONE_MIN_GAP), `${tag} ${id} 與 ${other} 太近`);
    });
}

export function createBattlePhoneLayoutSuite(): TestSuite {
    const suite = new TestSuite('BattlePhoneLayout (手機戰場版面)');

    for (const [w, h, inset] of SIZES) {
        suite.test(`${w}x${h}：按鈕至少 48（主要按鈕 60）、間隔至少 8、不出安全區`, () => {
            const layout = battlePhoneLayout(w, h, inset)!;
            const safe = { x: inset.left, y: inset.top, w: w - inset.left - inset.right, h: h - inset.top - inset.bottom };
            const buttons = layout.buttons as Record<string, PhoneRect>;
            checkGroup(`${w}x${h}`, buttons, safe);
            for (const id of ['tally0', 'tally1', 'tally2', 'tally3', 'tactics', 'duel', 'ultimate', 'endTurn']) {
                const r = buttons[id];
                assert.isTrue(r.w >= PHONE_MAIN_TOUCH - E && r.h >= PHONE_MAIN_TOUCH - E, `${w}x${h} 主要按鈕 ${id} 小於 60 ${text(r)}`);
            }
            checkGroup('選單', layout.menuItems, layout.menuPanel);
            checkGroup('教學卡', { next: layout.tutorialNext, fold: layout.tutorialFold }, layout.tutorial);
            // 直拿：教學卡在戰場下方，不蓋前線，也不蓋兵卡
            if (layout.orientation === 'portrait') {
                assert.isTrue(!near(layout.tutorial, layout.board, 0), `教學卡蓋住戰場 ${text(layout.tutorial)}`);
                assert.isTrue(!near(layout.tutorial, buttons.tally0, 0), `教學卡蓋住兵卡 ${text(layout.tutorial)}`);
            }
            const casts: Record<string, PhoneRect> = { close: layout.officerClose };
            layout.officerCasts.forEach((r, i) => { casts[`cast${i}`] = r; });
            checkGroup('發動', casts, layout.officerPanel);
            for (const panel of [layout.menuPanel, layout.officerPanel, layout.tutorial, layout.toast]) assert.isTrue(inside(panel, safe), `面板超出 ${text(panel)}`);
            // 橫拿左上我方塊裡有主將頭像（officer 鈕）：那是設計上的包含，不算蓋到
            for (const bar of [layout.bars, layout.spBar, ...(layout.topBlocks ? [layout.topBlocks.foe] : [])]) {
                assert.isTrue(inside(bar, safe));
                for (const [id, r] of Object.entries(buttons)) {
                    if (id === 'officer' && bar === layout.bars) continue;
                    assert.isTrue(!near(bar, r, 0), `${id} 蓋到狀態條`);
                }
            }
            if (layout.orientation === 'portrait') {
                for (const [id, r] of Object.entries(buttons)) if (id !== 'home') assert.isTrue(!near(layout.board, r, 0), `${id} 蓋到戰場`);
            }
        });
    }

    suite.test('與示意圖的數字一致', () => {
        const a = battlePhoneLayout(844, 390, NOTCH_H)!;
        // 橫拿（2026-12-25 改版）：左上我方塊、上中回合、右上敵方塊；右下結束回合最大
        assert.equals('47,6,208,60', text(a.bars));
        assert.equals('657,266,140,100', text(a.buttons.endTurn));
        assert.equals('422,268,70,70', text(a.buttons.ultimate));
        assert.equals('163,226,408,142', text(a.officerPanel));
        assert.equals('168,70,340,30', text(a.toast));
        const p = battlePhoneLayout(390, 844, NOTCH_V)!;
        assert.equals('0,159,390,376', text(p.board));
        assert.equals('168,738,84,60', text(p.buttons.duel));
        assert.equals('260,738,118,60', text(p.buttons.endTurn));
        assert.equals('314,482,64,48', text(p.buttons.home));
    });

    suite.test('奧義格：圓徑 70、整格高 98（圈外名牌在下）、直拿格下緣仍是 b-4，與兵卡間距至少 8', () => {
        for (const [w, h, inset] of SIZES.filter(([a, b]) => a < b)) {
            const layout = battlePhoneLayout(w, h, inset)!;
            const ult = layout.buttons.ultimate!;
            const b = h - inset.bottom;
            assert.equals(70, ult.h, `${w}x${h} 圓徑`);
            assert.equals(b - 4, ult.y + 98, `${w}x${h} 整格下緣要不動`);
            for (const id of ['tally0', 'tally1', 'tally2', 'tally3'] as const) {
                const card = layout.buttons[id]!;
                if (!near(card, ult, 0)) continue;
                assert.isTrue(card.y + card.h + PHONE_MIN_GAP <= ult.y, `${w}x${h} ${id} 與奧義圈太近`);
            }
        }
    });

    suite.test('奧義名牌：圓不被蓋、名牌上緣在圓下 2 內、招名與 SP 在名牌裡、SP 下緣到格下緣、不壓任何鄰格（直橫都測）', () => {
        // 頭像直徑 = 70×0.8−8 = 48，半徑 24；名牌上緣要在頭像下緣之下，圓才露得完整
        const FACE_R = 24;
        for (const [w, h, inset] of SIZES) {
            const tag = `${w}x${h}`;
            const layout = battlePhoneLayout(w, h, inset)!;
            const ult = layout.buttons.ultimate!;
            const { plate, name, sp } = ultPlateRects(ult);
            const screen: PhoneRect = { x: 0, y: 0, w, h };
            const cy = ult.y + ult.h / 2;
            assert.equals(PHONE_ULT_CIRCLE, ult.w, `${tag} 圓徑寬`);
            assert.equals(PHONE_ULT_CIRCLE, ult.h, `${tag} 圓徑高`);
            assert.isTrue(plate.y <= ult.y + ult.h + 2 + E, `${tag} 名牌上緣低於圓下緣+2`);
            assert.isTrue(plate.y >= cy + FACE_R - E, `${tag} 名牌蓋到臉`);
            const nameMid = name.y + name.h / 2;
            assert.isTrue(nameMid >= plate.y && nameMid <= plate.y + plate.h, `${tag} 招名中心不在名牌範圍內`);
            assert.isTrue(inside(name, plate) && inside(sp, plate), `${tag} 字行不在名牌內`);
            const cell = ult.y + PHONE_ULT_BOX_H;
            assert.isTrue(sp.y + sp.h >= cell - E, `${tag} SP 下緣高於按鈕格下緣`);
            assert.isTrue(inside(plate, screen) && inside(sp, screen), `${tag} 名牌或 SP 超出畫面`);
            for (const [id, r] of Object.entries(layout.buttons)) {
                if (id === 'ultimate' || !r) continue;
                assert.isTrue(!near(plate, r, 0), `${tag} 名牌壓到 ${id}`);
            }
        }
    });

    suite.test('平板與電腦不用手機版面', () => {
        assert.isTrue(battlePhoneLayout(1024, 768, NONE) === null);
        assert.isTrue(battlePhoneLayout(1920, 1080, NONE) === null);
    });

    suite.test('橫拿：教學卡先加寬、不往下長；提示條不壓到兩欄兵卡', () => {
        for (const [w, h, inset] of SIZES.filter(([a, b]) => a > b)) {
            const layout = battlePhoneLayout(w, h, inset)!;
            const plan = phoneTutorialPlan(layout, 45);
            assert.equals(layout.tutorial.h, plan.card.h, `${w}x${h} 往下長了`);
            assert.isTrue(inside(plan.next, plan.card) && inside(plan.fold, plan.card) && !near(plan.next, plan.fold, 0));
            for (const id of ['tally0', 'tally1', 'tally2', 'tally3'] as const) {
                assert.isTrue(!near(layout.toast, layout.buttons[id]!, 0), `${w}x${h} 提示條壓到 ${id}`);
            }
        }
    });

    suite.test('兵種說明卡：不壓兵卡與操作鈕、不出畫面，寬度放得下一行說明', () => {
        for (const [w, h, inset] of SIZES) {
            const layout = battlePhoneLayout(w, h, inset)!;
            const card = phoneUnitInfoRect(layout);
            assert.isTrue(card.w >= 300 - E, `${w}x${h} 太窄 ${text(card)}`);
            assert.isTrue(inside(card, { x: 0, y: 0, w, h }), `${w}x${h} 出畫面 ${text(card)}`);
            for (const id of Object.keys(layout.buttons) as (keyof typeof layout.buttons)[]) {
                const btn = layout.buttons[id];
                if (btn) assert.isTrue(!near(card, btn, 0), `${w}x${h} 說明卡壓到 ${id}`);
            }
            assert.isTrue(!near(card, layout.spBar, 0), `${w}x${h} 說明卡壓到鼓舞條`);
            assert.isTrue(card.h >= 91, `${w}x${h} 太矮 ${text(card)}`);
        }
    });

    suite.test('說明卡放不下全文時停在半行，不會剛好切在整行讓人以為句子沒完', () => {
        for (let max = 60; max <= 260; max += 7) {
            const h = halfLineViewport(max, 12, 28);
            assert.isTrue(h <= max, `${max} 變高了 ${h}`);
            assert.equals(14, (h - 12) % 28);
        }
        assert.equals(40, halfLineViewport(40, 12, 28));
        assert.equals(90, halfLineViewport(90, 12, 0));
    });

    return suite;
}
