/**
 * LifeVenueSpotLayout.test.ts — 直拿店內「這裡能做什麼」圓鈕版面與打工鈕不疊
 * 由 run-cli.ts 自動蒐集 create*Suite()。
 */
import * as fs from 'fs';
import * as path from 'path';
import { assert, TestSuite } from './TestRunner';
import { venueListButtonRect, venueSpotCeiling } from '../assets/scripts/ui/life/LifeVenueSpotLayout';
import { layoutBottomRow, rectsOverlap, type Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { workButtonRel } from '../assets/scripts/ui/life/LifeWorkButtonPlan';

const W = 780;
const H = 1688;
const ROW = layoutBottomRow(W, H, [0.36, 0.3, workButtonRel(true)]);
const BUTTONS: Rect[] = [ROW.find, ...ROW.others, layoutMailEnvelope(W, H, ROW.find, [])];
/** 實拍茶館三人（含頭上圖示） */
const PEOPLE: Rect[] = [{ x: -320, y: -640, w: 210, h: 650 }, { x: -110, y: -450, w: 220, h: 590 }, { x: 110, y: -620, w: 210, h: 640 }];
const SRC = fs.readFileSync(path.join(__dirname, '..', 'assets', 'scripts', 'ui', 'life', 'cocos', 'LifeProtoScene.ts'), 'utf8');

export function createLifeVenueSpotLayoutSuite(): TestSuite {
    const suite = new TestSuite('LifeVenueSpotLayout (直拿店內圓鈕)');

    suite.test('圓鈕靠右、在畫面內、不壓人與鈕、不進上方三分之一', () => {
        for (const people of [[] as Rect[], PEOPLE]) {
            const r = venueListButtonRect(W, H, BUTTONS, people, 136, 12)!;
            assert.isTrue(!!r);
            assert.isTrue(r.x + r.w <= W / 2 && r.x + r.w / 2 > 0 && r.y >= -H / 2, '不在右側畫面內');
            assert.isTrue(r.y + r.h <= venueSpotCeiling(H) + 1e-6, '進了上方三分之一');
            assert.isTrue(![...BUTTONS, ...people].some((b) => rectsOverlap(r, b)), '壓到鈕或人');
        }
    });

    suite.test('狀態卡開著也不壓卡', () => {
        const card: Rect = { x: -360, y: -660, w: 720, h: 380 };
        const r = venueListButtonRect(W, H, [...BUTTONS, card], PEOPLE, 136, 12)!;
        assert.isTrue(!rectsOverlap(r, card));
    });

    suite.test('打工鈕在底列、不與任何鈕相疊；直拿進店會重排', () => {
        const all = [ROW.find, ...ROW.others];
        all.forEach((r, i) => assert.isTrue(!all.some((o, j) => j !== i && rectsOverlap(r, o)), '底列互疊'));
        assert.isTrue(/this\.layoutPlayerButtons\(this\.w, this\.h\);\r?\n\s*this\.refreshWorkButton\(\);/.test(SRC), '換場景要重排打工鈕');
    });

    return suite;
}
