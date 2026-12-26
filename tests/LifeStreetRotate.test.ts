/**
 * LifeStreetRotate.test.ts — 大街直橫切換（真實尺寸 844×390、390×844，另含兩倍畫布）
 * 鎖住：大頭與名牌不互蓋、不壓底部鈕／事件列／信封／節慶入口／跳過鈕；來回轉結果相同；直橫看畫面不看世界尺寸。
 */
import { assert, TestSuite } from './TestRunner';
import { landscapeHeadBand, spreadLandscapeHeads, spreadPortraitHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { bigHeadSize, bigHeadTagPx, cssUnit, longStreetFeetBand, longStreetWorldWidth } from '../assets/scripts/ui/life/LifeStreetStyle';
import { streetFigureHeight } from '../assets/scripts/ui/life/LifeStreetFigure';
import { layoutBottomRow, layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import type { Rect } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { encounterBarRect, layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { festivalEntryRect } from '../assets/scripts/ui/life/LifeFestivalPlay';
import { isPortrait, streetTopBarH, uiUnitH } from '../assets/scripts/ui/life/LifePortraitLayout';
import { placeSlotSkipButton, slotSkipBlockedRects } from '../assets/scripts/ui/life/LifeSlotSkip';
import { treasuryBarLayout } from '../assets/scripts/ui/life/LifeLayoutMetrics';
import { resolveLifeUiLayout } from '../assets/scripts/ui/life/ScenePanelController';
import { passerbyDiameter } from '../assets/scripts/ui/civilian/CivilianStreetLayer';

const PAIRS = [[844, 390], [1688, 780]] as const;
const NAMES = ['a', 'b', 'c', 'd', 'e', 'f'];

const hit = (a: Rect, b: Rect): boolean => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

/** 畫面上的固定浮層（原點在中心）；跳過鈕最後放，避開其他浮層 */
function overlays(w: number, h: number): { name: string; r: Rect }[] {
    const portrait = isPortrait(w, h);
    const bar = encounterBarRect(w, h, uiUnitH(w, h), portrait);
    const find = layoutFindButton(w, h, []);
    const mail = layoutMailEnvelope(w, h, find, [bar]);
    const entry = festivalEntryRect(w, h, find.y + find.h + 12, mail);
    const row = layoutBottomRow(w, h, portrait ? [0.36, 0.3] : [0.17, 0.105]).others;
    const toBl = (r: Rect): Rect => ({ x: r.x + w / 2, y: r.y + h / 2, w: r.w, h: r.h });
    const badge = resolveLifeUiLayout(w, h).slotBadge;
    const money = treasuryBarLayout(badge, w, h, '金 999,999 糧 999,999', '欠薪 9,999');
    const skip = placeSlotSkipButton({
        viewW: w, viewH: h, badge, bar: money.bar, arrears: money.arrears,
        above: toBl(find), blocked: [...slotSkipBlockedRects(w, h), toBl(mail), toBl(entry), toBl(bar)],
    });
    assert.isTrue(mail.fits, `${w}x${h} 信封放不下`);
    const out = [{ name: '事件列', r: bar }, { name: '找人', r: find }, { name: '信封', r: mail }, { name: '節慶入口', r: entry },
        ...row.map((r, i) => ({ name: `底部鈕${i}`, r }))];
    assert.isTrue(!!skip, `${w}x${h} 跳過鈕放不下`);
    if (skip) out.push({ name: '跳過', r: { x: skip.x - w / 2, y: skip.y - h / 2, w: skip.w, h: skip.h } });
    return out;
}

/** 大頭（含彈跳高度）與腳下名牌的矩形，換成畫面座標（直拿開場鏡位停在街的最左邊） */
function streetRects(w: number, h: number, n: number): Rect[] {
    const portrait = isPortrait(w, h);
    const ww = longStreetWorldWidth(w, h);
    const spots = portrait
        ? spreadPortraitHeads(NAMES.slice(0, n), w, h, ww, longStreetFeetBand(ww, h, bigHeadTagPx(w, h), true))
        : spreadLandscapeHeads(NAMES.slice(0, n), w, h, landscapeHeadBand(h));
    const panX = portrait ? (ww - w) / 2 : 0;
    return Object.keys(spots).map((id) => {
        const p = spots[id];
        const d = bigHeadSize(h);
        const width = Math.max(d, (3 * 12 + 12 * 0.8) * cssUnit(w, h));
        const tag = bigHeadTagPx(w, h);
        return { x: p.x + panX - width / 2, y: p.y - tag, w: width, h: tag + d * 1.14 };
    });
}

function checkClear(w: number, h: number): void {
    const solid = overlays(w, h);
    for (let i = 0; i < solid.length; i++) for (let j = i + 1; j < solid.length; j++) {
        assert.isFalse(hit(solid[i].r, solid[j].r), `${w}x${h} ${solid[i].name} 蓋到 ${solid[j].name}`);
    }
    for (let n = 1; n <= 6; n++) {
        const people = streetRects(w, h, n);
        assert.equals(n, people.length);
        people.forEach((p, i) => {
            assert.isTrue(p.x >= -w / 2 && p.x + p.w <= w / 2, `${w}x${h} n=${n} 第 ${i} 位出畫面`);
            assert.isTrue(p.y + p.h <= h / 2 - streetTopBarH(w, h), `${w}x${h} n=${n} 第 ${i} 位壓頂欄`);
            for (const o of solid) assert.isFalse(hit(p, o.r), `${w}x${h} n=${n} 第 ${i} 位被${o.name}蓋到`);
            for (let j = i + 1; j < people.length; j++) assert.isFalse(hit(p, people[j]), `${w}x${h} n=${n} 第 ${i}、${j} 位互蓋`);
        });
    }
}

export function createLifeStreetRotateSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetRotate (大街直橫切換)');

    suite.test('橫拿 844×390：大頭、名牌、浮層互不蓋', () => {
        for (const [w, h] of PAIRS) checkClear(w, h);
    });

    suite.test('直拿 390×844：大頭、名牌、浮層互不蓋', () => {
        for (const [w, h] of PAIRS) checkClear(h, w);
    });

    suite.test('來回轉：橫→直→橫結果相同；長街世界寬大於高仍以畫面判直橫', () => {
        assert.isTrue(longStreetWorldWidth(390, 844) > 844);
        assert.isTrue(isPortrait(390, 844));
        const first = JSON.stringify([overlays(844, 390), streetRects(844, 390, 6)]);
        overlays(390, 844);
        streetRects(390, 844, 6);
        assert.equals(first, JSON.stringify([overlays(844, 390), streetRects(844, 390, 6)]));
    });

    suite.test('路人頭像直徑：仍不超過 48 CSS px（短邊 390 為準），且不大於武將大頭', () => {
        // 直拿：武將大頭夠大，路人維持 48 CSS px
        assert.equals(48, passerbyDiameter(390, 844));
        // 橫拿：畫面高小，武將大頭跟著變小，路人依武將大頭的 0.9 倍收斂
        assert.isTrue(passerbyDiameter(844, 390) <= 0.9 * bigHeadSize(390) + 1e-9);
        assert.isTrue(passerbyDiameter(844, 390) < 48);
        assert.isTrue(passerbyDiameter(1688, 780) <= 0.9 * bigHeadSize(780) + 1e-9);
        assert.isTrue(passerbyDiameter(1688, 780) <= 96);
    });

    return suite;
}
