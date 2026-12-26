/**
 * LifeVenueSpotLayout.test.ts — 直拿店內「這裡能做什麼」圓鈕版面與打工鈕不疊
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { venueListButtonRect, venueListSheet, venueSpotCeiling } from '../assets/scripts/ui/life/LifeVenueSpotLayout';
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

    suite.test('清單面板貼底滿寬、項目不少、列高至少 48 CSS px、不互疊、高度剛好', () => {
        const u = W / 390;
        for (const n of [1, 3, 4, 5, 6]) {
            const L = venueListSheet(W, H, n);
            assert.equals(W, L.panel.w);
            assert.equals(-H / 2, L.panel.y);
            assert.equals(n, L.items.length);
            const all = [L.title, ...L.items, L.close];
            all.forEach((r, i) => {
                assert.isTrue(r.y >= L.panel.y && r.y + r.h <= L.panel.y + L.panel.h + 1e-6 && r.x >= -W / 2 && r.x + r.w <= W / 2 + 1e-6, '出面板');
                assert.isTrue(!all.some((o, j) => j !== i && rectsOverlap(r, o)), '互疊');
            });
            assert.isTrue([...L.items, L.close].every((r) => r.h >= 48 * u), '太矮');
            assert.isTrue(L.title.y - Math.max(...L.items.map((r) => r.y + r.h)) <= 12 * u, '中段有空白');
        }
    });

    suite.test('橫拿清單也在畫面內、字 18 放得下；橫拿店內走同一套清單', () => {
        for (const n of [1, 3, 5, 6]) {
            const L = venueListSheet(844, 390, n);
            assert.isTrue(L.panel.y + L.panel.h <= 195 && L.items.every((r) => r.h >= 48 && r.w > 18 * 8), '橫拿出畫面');
        }
        assert.isTrue(/if \(this\.isShopInterior\(\)\) this\.keepSpotsInList\(\);/.test(SRC));
    });

    suite.test('打工鈕在底列、不與任何鈕相疊；直拿進店會重排', () => {
        const all = [ROW.find, ...ROW.others];
        all.forEach((r, i) => assert.isTrue(!all.some((o, j) => j !== i && rectsOverlap(r, o)), '底列互疊'));
        assert.isTrue(/this\.layoutPlayerButtons\(this\.w, this\.h\);\r?\n\s*this\.refreshWorkButton\(\);/.test(SRC), '換場景要重排打工鈕');
    });

    return suite;
}
