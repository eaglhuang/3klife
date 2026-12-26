/**
 * LifeVenueSpotLayout.test.ts — 直拿店內「這裡能做什麼」圓鈕版面與打工鈕不疊
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { venueListButtonRect, venueMenuSheet, venueSpotCeiling, VENUE_MENU_MAX_H_RATIO, VENUE_MENU_MAX_W_RATIO } from '../assets/scripts/ui/life/LifeVenueSpotLayout';
import { layoutBottomRow, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { workButtonRel } from '../assets/scripts/ui/life/LifeWorkButtonPlan';
import { pickVenueHit, venueHitBox, venueHitReserves, type VenueHitEntry } from '../assets/scripts/ui/life/LifeVenueFigureHit';

const W = 780;
const H = 1688;
const ROW = layoutBottomRow(W, H, [0.36, 0.3, workButtonRel(true)]);
const MAIL = layoutMailEnvelope(W, H, ROW.find, []);
const BUTTONS: Rect[] = [ROW.find, ...ROW.others, MAIL];
const SRC = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');

export function createLifeVenueSpotLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueSpotLayout (直拿店內圓鈕)');

    suite.test('圓鈕固定右下（信封左邊、底列上方）、不壓鈕；各店同一位置', () => {
        const r = venueListButtonRect(W, H, MAIL, BUTTONS, 136, 12)!;
        assert.isTrue(r.x + r.w / 2 > 0 && r.y + r.h / 2 < -H / 4, '不在右下');
        assert.isTrue(r.x + r.w <= MAIL.x && r.y + r.h <= venueSpotCeiling(H), '沒在信封左邊');
        assert.isTrue(!BUTTONS.some((b) => rectsOverlap(r, b)), '壓到鈕');
    });

    suite.test('直橫、1～4 位武將：圓鈕中心點不在任何人物框內（照實際點擊判定）', () => {
        const SLOTS = [[0.3, 0.8], [0.78, 0.87], [0.52, 0.72], [0.16, 0.62]];
        for (const [w, h] of [[780, 1688], [1080, 1920], [1080, 2340], [1920, 1080], [2340, 1080]]) {
            const row = layoutBottomRow(w, h, [0.36, 0.3, workButtonRel(true)]);
            const mail = layoutMailEnvelope(w, h, row.find, []);
            const buttons = [row.find, ...row.others, mail];
            const d = 68 * Math.min(w, h) / 390;
            for (let n = 1; n <= 4; n++) {
                const figures: VenueHitEntry[] = SLOTS.slice(0, n).map(([fx, fy], i) => ({ id: `g${i}`, duty: false, order: i, box: venueHitBox(-w / 2 + w * fx, h / 2 - h * fy, Math.min(w, h) * 0.45, Math.min(w, h) * 0.75) }));
                const reserves = venueHitReserves(figures);
                const rects = [...reserves, ...figures].map((f) => f.box);
                const r = venueListButtonRect(w, h, mail, buttons, d, 6, rects)!;
                assert.equals(null, pickVenueHit(figures, r.x + r.w / 2, r.y + r.h / 2, reserves), `${w}x${h} ${n} 位：中心點到人`);
                assert.isTrue(!buttons.some((b) => rectsOverlap(r, b)), `${w}x${h} ${n} 位：壓到鈕`);
                assert.isTrue(r.x >= -w / 2 && r.x + r.w <= w / 2 && r.y + r.h <= venueSpotCeiling(h), `${w}x${h} ${n} 位：出範圍`);
            }
        }
    });

    suite.test('人物佔滿、沒有空位：退回原本的位置；沒有人物時位置不變', () => {
        const plain = venueListButtonRect(W, H, MAIL, BUTTONS, 136, 12)!;
        const full: Rect = { x: -W / 2 - 200, y: -H / 2 - 200, w: W + 400, h: H + 400 };
        assert.equals(JSON.stringify(plain), JSON.stringify(venueListButtonRect(W, H, MAIL, BUTTONS, 136, 12, [full])));
        assert.equals(JSON.stringify(plain), JSON.stringify(venueListButtonRect(W, H, MAIL, BUTTONS, 136, 12, [])));
    });

    suite.test('直拿場景把人物框交給圓鈕版面，框變了會重排', () => {
        assert.isTrue(SRC.includes('68 * u, 6 * u, figures)'));
        assert.isTrue(/this\.workListed, figures\]\)/.test(SRC));
    });

    suite.test('狀態卡開著也不壓卡', () => {
        const card: Rect = { x: -360, y: -660, w: 720, h: 380 };
        const r = venueListButtonRect(W, H, MAIL, [...BUTTONS, card], 136, 12)!;
        assert.isTrue(!rectsOverlap(r, card));
    });

    suite.test('小面板貼圓鈕上方展開：右緣對齊圓鈕、不壓圓鈕、不出畫面（直拿 1 項與 8 項）', () => {
        for (const [w, h] of [[390, 844], [780, 1688]]) {
            const u = Math.min(w, h) / 390;
            const d = 68 * u;
            const anchor: Rect = { x: w / 2 - 12 * u - d, y: -h / 2 + 150 * u, w: d, h: d };
            for (const n of [1, 8]) {
                const S = venueMenuSheet(w, h, n, anchor);
                assert.isTrue(S.panel.w <= w * VENUE_MENU_MAX_W_RATIO.portrait + 1e-6, `${w}x${h} ${n} 項：超過直拿 70% 寬`);
                assert.isTrue(S.panel.h <= h * VENUE_MENU_MAX_H_RATIO + 1e-6, `${w}x${h} ${n} 項：超過 50% 高`);
                assert.isTrue(S.panel.y >= anchor.y + anchor.h, `${w}x${h} ${n} 項：蓋到圓鈕`);
                assert.isTrue(Math.abs(S.panel.x + S.panel.w - (anchor.x + anchor.w)) < 1e-6, `${w}x${h} ${n} 項：沒貼右緣`);
                assert.isTrue(S.panel.x >= -w / 2 && S.panel.x + S.panel.w <= w / 2 && S.panel.y + S.panel.h <= h / 2, `${w}x${h} ${n} 項：出畫面`);
                assert.isTrue(!rectsOverlap(S.panel, anchor), `${w}x${h} ${n} 項：面板與圓鈕相疊`);
            }
        }
    });

    suite.test('標題在面板內頂端、水平置中，高度算入標題（直拿 0／1／8 項、橫拿）', () => {
        for (const [w, h] of [[390, 844], [844, 390], [780, 1688]]) {
            const u = Math.min(w, h) / 390;
            const d = 68 * u;
            const anchor: Rect = { x: w / 2 - 12 * u - d, y: -h / 2 + 150 * u, w: d, h: d };
            for (const n of [0, 1, 8]) {
                const S = venueMenuSheet(w, h, n, anchor);
                const inside = S.title.x >= S.panel.x && S.title.x + S.title.w <= S.panel.x + S.panel.w
                    && S.title.y >= S.panel.y && S.title.y + S.title.h <= S.panel.y + S.panel.h;
                assert.isTrue(inside, `${w}x${h} ${n} 項：標題跑出面板`);
                assert.isTrue(Math.abs((S.title.x + S.title.w / 2) - (S.panel.x + S.panel.w / 2)) < 1e-6, `${w}x${h} ${n} 項：標題沒置中`);
                assert.isTrue(S.panel.y + S.panel.h - (S.title.y + S.title.h) <= 10 * u + 1e-6, `${w}x${h} ${n} 項：標題不在頂端`);
                assert.isTrue(S.view.y >= S.panel.y && S.view.y + S.view.h <= S.title.y + 1e-6, `${w}x${h} ${n} 項：可視窗壓到標題`);
            }
        }
    });
    suite.test('每項高 56 CSS px、項目在可視窗內、不互疊；1 項不捲、8 項直拿超過一半才捲', () => {
        const one = venueMenuSheet(390, 844, 1, { x: 100, y: -400, w: 68, h: 68 });
        assert.isTrue(!one.scrollable && one.items.length === 1, '1 項不該捲');
        assert.isTrue(Math.abs(one.items[0].h - 56) < 1e-6, '1 項列高不是 56');
        assert.isTrue(one.items.every((r) => r.y >= one.view.y - 1e-6 && r.y + r.h <= one.view.y + one.view.h + 1e-6), '1 項出可視窗');

        const eight = venueMenuSheet(390, 844, 8, { x: 100, y: -400, w: 68, h: 68 });
        assert.equals(8, eight.items.length);
        assert.isTrue(eight.scrollable, '直拿 8 項應捲動（超過畫面一半）');
        assert.isTrue(eight.items.every((r) => Math.abs(r.h - 56) < 1e-6), '8 項列高不是 56');
        const all = [eight.title, eight.view];
        assert.isTrue(!rectsOverlap(all[0], all[1]), '標題與可視窗相疊');
        assert.isTrue(eight.items.every((r) => r.x === eight.view.x && r.w === eight.view.w), '項目寬度不是可視窗寬');
    });

    suite.test('橫拿：寬不超過畫面 35%、高不超過 50%；8 項要捲；1 項不捲', () => {
        const anchor: Rect = { x: 844 / 2 - 12 - 68, y: -390 / 2 + 60, w: 68, h: 68 };
        const one = venueMenuSheet(844, 390, 1, anchor);
        assert.isTrue(one.panel.w <= 844 * VENUE_MENU_MAX_W_RATIO.landscape + 1e-6, '橫拿超過 35% 寬');
        assert.isTrue(!one.scrollable, '橫拿 1 項不該捲');
        const eight = venueMenuSheet(844, 390, 8, anchor);
        assert.isTrue(eight.panel.h <= 390 * VENUE_MENU_MAX_H_RATIO + 1e-6, '橫拿超過 50% 高');
        assert.isTrue(eight.scrollable, '橫拿 8 項應捲動');
        assert.isTrue(!rectsOverlap(eight.panel, anchor), '橫拿面板與圓鈕相疊');
        assert.isTrue(/if \(this\.isShopInterior\(\)\) this\.keepSpotsInList\(\);/.test(SRC));
    });

    suite.test('舊的整寬大「關閉」鈕與整屏壓暗已拿掉', () => {
        const body = SRC.slice(SRC.indexOf('private openSpotList'), SRC.indexOf('private hideSpotList'));
        assert.isTrue(!/name\s*===?\s*'Close'|'Close'/.test(body), '還有 Close 鈕');
        assert.isTrue(!/new Color\(0, 0, 0, 120\)/.test(body), '還有整屏壓暗');
    });

    suite.test('打工鈕在底列、不與任何鈕相疊；直拿進店會重排', () => {
        const all = [ROW.find, ...ROW.others];
        all.forEach((r, i) => assert.isTrue(!all.some((o, j) => j !== i && rectsOverlap(r, o)), '底列互疊'));
        assert.isTrue(/this\.layoutPlayerButtons\(this\.w, this\.h\);\r?\n\s*this\.refreshWorkButton\(\);/.test(SRC), '換場景要重排打工鈕');
    });

    return suite;
}
