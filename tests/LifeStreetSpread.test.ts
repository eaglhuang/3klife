/**
 * LifeStreetSpread.test.ts — 橫式大街全身小人站位（純函式）
 * 鎖住：4～6 位不重疊、左中右都有人、不壓頭像欄、不碰右下按鈕列、左右各留半個身寬、走動範圍在格內、結果固定。
 * 另鎖住（2～6 位）：左右兩端各至少 1 位（端＝離中心超過街寬四分之一）、總數不變、不進避開區（頭像欄、頂欄、按鈕列）、
 * 整個身體在畫面內、走動抽樣後兩端仍有人；直式 390×844 結果與修改前相同（寫死數值）。
 */
import type { Rect, StreetConfig } from '../assets/scripts/ui/life/LifeStreetModel';
import { spreadPortraitHeads } from '../assets/scripts/ui/life/LifeStreetSpread';
import { bigHeadSize, bigHeadTagPx, longStreetFeetBand, longStreetFit, longStreetWorldWidth, LONG_STREET } from '../assets/scripts/ui/life/LifeStreetStyle';
import { signBox } from '../assets/scripts/ui/life/LifeMarketMapModel';
import type { MarketMapFile } from '../assets/scripts/ui/life/LifeMarketMapModel';
import { layoutBottomRow, layoutFindButton } from '../assets/scripts/ui/life/LifeFindButtonLayout';
import { encounterBarRect, layoutMailEnvelope } from '../assets/scripts/ui/life/LifeMailEnvelopeLayout';
import { festivalButtons, festivalEntryRect, festivalStageCenter } from '../assets/scripts/ui/life/LifeFestivalPlay';
import { uiUnitH } from '../assets/scripts/ui/life/LifePortraitLayout';
import mapJson from '../assets/resources/data/life-market-street.json';
import { assert, TestSuite } from './TestRunner';
import { bodiesCrowded, spreadStreetPeople, streetBodyWidth, streetFigureHeight } from '../assets/scripts/ui/life/LifeStreetFigure';
import { createWalker, layoutStreet, pickWanderTarget } from '../assets/scripts/ui/life/LifeStreetModel';
import { landscapeSpreadBounds, spreadLandscapeFigures } from '../assets/scripts/ui/life/LifeStreetSpread';
import { treasuryBarLayout } from '../assets/scripts/ui/life/LifeLayoutMetrics';
import { placeSlotSkipButton, slotSkipBlockedRects } from '../assets/scripts/ui/life/LifeSlotSkip';
import { resolveLifeUiLayout } from '../assets/scripts/ui/life/ScenePanelController';
import { streetTopBarH } from '../assets/scripts/ui/life/LifePortraitLayout';

const SIZES: ReadonlyArray<readonly [number, number]> = [[844, 390], [1688, 780], [1920, 1080]];
/** 題目指定的三種橫式（1280×720 為標準 720p） */
const LANDSCAPE_SIZES: ReadonlyArray<readonly [number, number]> = [[1280, 720], [844, 390], [1920, 1080]];
/** 直式測試用的假街設定（與修改前測試時的數值相同） */
const PORTRAIT_CFG = {
    venues: ['v0', 'v1', 'v2', 'v3', 'v4', 'v5'],
    layout: { landscapeCols: 4, portraitCols: 2, marginXRel: 0.04, marginTopRel: 0.1, marginBottomRel: 0.2, buildingHeightRel: 0.5, yardHeightRel: 0.4, headMinPx: 20, headMaxPx: 60, headRelCell: 0.3 },
} as unknown as StreetConfig;
/** spreadStreetPeople(390×844) 的輸出（四捨五入到小數三位）；12/24 總PM 裁定人物放大 15% 後改基準（站位 x/y 不變，只有走動範圍收窄） */
const PORTRAIT_BASELINE_3 = '{"g0":{"x":-119.6,"y":-182.304,"yard":{"x":-119.6,"y":-241.384,"w":0,"h":118.16}},"g2":{"x":0,"y":207.624,"yard":{"x":-36.02,"y":148.544,"w":72.041,"h":118.16}},"g1":{"x":119.6,"y":-16.88,"yard":{"x":93.24,"y":-75.96,"w":52.72,"h":118.16}}}';
const PORTRAIT_BASELINE_5 = '{"g0":{"x":-143.52,"y":-182.304,"yard":{"x":-143.52,"y":-241.384,"w":0,"h":118.16}},"g2":{"x":-71.76,"y":207.624,"yard":{"x":-83.86,"y":148.544,"w":24.201,"h":118.16}},"g4":{"x":0,"y":-16.88,"yard":{"x":-2.44,"y":-75.96,"w":4.88,"h":118.16}},"g1":{"x":71.76,"y":325.784,"yard":{"x":59.66,"y":266.704,"w":24.201,"h":70.896}},"g3":{"x":143.52,"y":-111.408,"yard":{"x":143.52,"y":-170.488,"w":0,"h":118.16}}}';
const roundReplacer = (_k: string, v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const ids = (n: number) => Array.from({ length: n }, (_, i) => `g${i}`);
const EPS = 1e-6;

interface Box { x: number; y: number; w: number; h: number }

/** 人物的身體矩形（腳在 y，身體往上長） */
function bodyOf(x: number, y: number, H: number): Box {
    return { x, y, w: streetBodyWidth(H, false, y), h: streetFigureHeight(H, false, y) };
}

/** 矩形的 x 是左緣，Box 的 x 是中心；比對前先換算 */
function boxOf(r: { x: number; y: number; w: number; h: number }): Box {
    return { x: r.x + r.w / 2, y: r.y, w: r.w, h: r.h };
}

function intersects(a: Box, b: Box): boolean {
    const hOv = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
    const vOv = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    return hOv > 0 && vOv > 0;
}

export function createLifeStreetSpreadSuite(): TestSuite {
    const suite = new TestSuite('LifeStreetSpread (橫式大街站位)');

    suite.test('4～6 位：身體彼此不重疊（站位與走動範圍的四個角都查）', () => {
        for (const [W, H] of SIZES) {
            for (let n = 4; n <= 6; n++) {
                const spots = spreadLandscapeFigures(ids(n), W, H);
                const list = Object.values(spots);
                assert.equals(n, list.length);
                for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
                    for (const xa of [list[i].yard.x, list[i].yard.x + list[i].yard.w]) for (const xb of [list[j].yard.x, list[j].yard.x + list[j].yard.w])
                        for (const fa of [0, 1]) for (const fb of [0, 1]) {
                            const a = bodyOf(xa, list[i].yard.y + list[i].yard.h * fa, H);
                            const b = bodyOf(xb, list[j].yard.y + list[j].yard.h * fb, H);
                            assert.isFalse(bodiesCrowded(a, b), `${W}x${H} n=${n} 重疊`);
                        }
                }
            }
        }
    });

    suite.test('左、中、右三段都有人，近處與遠處各有', () => {
        for (const [W, H] of SIZES) {
            for (let n = 4; n <= 6; n++) {
                const list = Object.values(spreadLandscapeFigures(ids(n), W, H));
                assert.isTrue(list.some((s) => s.x < -W / 6), `${W}x${H} n=${n} 左段沒人`);
                assert.isTrue(list.some((s) => Math.abs(s.x) < W / 6), `${W}x${H} n=${n} 中段沒人`);
                assert.isTrue(list.some((s) => s.x > W / 6), `${W}x${H} n=${n} 右段沒人`);
                const lows = list.filter((s) => s.y === Math.min(...list.map((t) => t.y))).length;
                const highs = list.filter((s) => s.y === Math.max(...list.map((t) => t.y))).length;
                assert.isTrue(lows >= 2 && highs >= 2, `${W}x${H} n=${n} 近／遠各要 2 位以上`);
            }
        }
    });

    suite.test('不壓左側頭像欄；左右各留半個身寬（身體不超出可用範圍）', () => {
        for (const [W, H] of SIZES) {
            const b = landscapeSpreadBounds(W, H);
            assert.isTrue(b.xMin > b.railRight, `${W}x${H} 可用範圍要在頭像欄右邊`);
            for (let n = 4; n <= 6; n++) {
                for (const s of Object.values(spreadLandscapeFigures(ids(n), W, H))) {
                    const body = bodyOf(s.x, s.y, H);
                    assert.isTrue(body.x - body.w / 2 >= b.railRight - EPS, `${W}x${H} 壓到頭像欄`);
                    assert.isTrue(body.x + body.w / 2 <= W / 2 + EPS, `${W}x${H} 超出右緣`);
                    assert.isFalse(intersects(body, boxOf(b.button)), `${W}x${H} 身體碰到右下按鈕列`);
                    assert.isTrue(s.yard.x >= b.xMin - EPS && s.yard.x + s.yard.w <= b.xMax + EPS, `${W}x${H} 走動範圍超出可用範圍`);
                    assert.isTrue(s.yard.y >= b.ground.y - EPS && s.yard.y + s.yard.h <= b.ground.y + b.ground.h + EPS, `${W}x${H} 走動超出走動帶`);
                }
            }
        }
    });

    suite.test('結果固定：同一批人（順序不同）每次一樣', () => {
        const a = spreadLandscapeFigures(['c', 'a', 'b', 'd', 'e'], 1688, 780);
        const b = spreadLandscapeFigures(['e', 'd', 'b', 'a', 'c'], 1688, 780);
        assert.equals(JSON.stringify(a), JSON.stringify(b));
        assert.equals(0, Object.keys(spreadLandscapeFigures([], 1688, 780)).length);
    });

    suite.test('橫式 2～6 位：左右兩端各至少 1 位（端＝x ≤ -W/4 或 x ≥ W/4）', () => {
        for (const [W, H] of LANDSCAPE_SIZES) {
            for (let n = 2; n <= 6; n++) {
                const list = Object.values(spreadLandscapeFigures(ids(n), W, H));
                assert.isTrue(list.some((s) => s.x <= -W / 4), `${W}x${H} n=${n} 左端沒人`);
                assert.isTrue(list.some((s) => s.x >= W / 4), `${W}x${H} n=${n} 右端沒人`);
            }
        }
    });

    suite.test('橫式 2～6 位：總數不變、身體在畫面內、不進頭像欄／頂欄／按鈕列、彼此不重疊（站位與走動四角）', () => {
        for (const [W, H] of LANDSCAPE_SIZES) {
            const b = landscapeSpreadBounds(W, H);
            const topBar = streetTopBarH(W, H);
            for (let n = 2; n <= 6; n++) {
                const list = Object.values(spreadLandscapeFigures(ids(n), W, H));
                assert.equals(n, list.length, `${W}x${H} n=${n} 人數變了`);
                for (const s of list) {
                    const body = bodyOf(s.x, s.y, H);
                    assert.isTrue(body.x - body.w / 2 >= -W / 2 - EPS && body.x + body.w / 2 <= W / 2 + EPS, `${W}x${H} 身體超出左右`);
                    assert.isTrue(body.y >= -H / 2 - EPS && body.y + body.h <= H / 2 - topBar + EPS, `${W}x${H} 身體超出上下（頂欄）`);
                    assert.isTrue(body.x - body.w / 2 >= b.railRight - EPS, `${W}x${H} n=${n} 壓到頭像欄`);
                    assert.isFalse(intersects(body, boxOf(b.button)), `${W}x${H} n=${n} 碰到按鈕列`);
                }
                for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
                    for (const xa of [list[i].yard.x, list[i].yard.x + list[i].yard.w]) for (const xb of [list[j].yard.x, list[j].yard.x + list[j].yard.w])
                        for (const fa of [0, 1]) for (const fb of [0, 1]) {
                            const pa = bodyOf(xa, list[i].yard.y + list[i].yard.h * fa, H);
                            const pb = bodyOf(xb, list[j].yard.y + list[j].yard.h * fb, H);
                            assert.isFalse(bodiesCrowded(pa, pb), `${W}x${H} n=${n} 重疊`);
                        }
                }
            }
        }
    });

    suite.test('橫式 2～6 位：走動抽樣後（40 次×每人）目的地仍不進避開區，左端人留在左四分之一、右端人留在右四分之一', () => {
        for (const [W, H] of LANDSCAPE_SIZES) {
            const b = landscapeSpreadBounds(W, H);
            for (let n = 2; n <= 6; n++) {
                const spots = spreadLandscapeFigures(ids(n), W, H);
                const names = Object.keys(spots);
                const leftId = names.reduce((p, c) => (spots[c].x < spots[p].x ? c : p));
                const rightId = names.reduce((p, c) => (spots[c].x > spots[p].x ? c : p));
                for (const id of names) {
                    const s = spots[id];
                    const headH = Math.min(H * 0.1, s.yard.h * 0.3);
                    for (let pick = 0; pick < 40; pick++) {
                        const w = createWalker(s.x, s.y);
                        w.pick = pick;
                        const t = pickWanderTarget(w, s.yard, headH, W * 0.25, id);
                        assert.isTrue(t.x >= s.yard.x - EPS && t.x <= s.yard.x + s.yard.w + EPS, `${W}x${H} n=${n} 目的地跑出自己的段`);
                        const body = bodyOf(t.x, t.y, H);
                        assert.isTrue(body.x - body.w / 2 >= b.railRight - EPS, `${W}x${H} n=${n} 目的地壓到頭像欄`);
                        assert.isFalse(intersects(body, boxOf(b.button)), `${W}x${H} n=${n} 目的地碰到按鈕列`);
                        if (id === leftId) assert.isTrue(t.x <= -W / 4 + EPS, `${W}x${H} n=${n} 走動後左端沒人`);
                        if (id === rightId) assert.isTrue(t.x >= W / 4 - EPS, `${W}x${H} n=${n} 走動後右端沒人`);
                    }
                }
            }
        }
    });

    suite.test('橫式 2～6 位：右端的人（站位與走動範圍）不被府庫條、欠薪、跳過鈕蓋到', () => {
        for (const [W, H] of LANDSCAPE_SIZES) {
            const badge = resolveLifeUiLayout(W, H).slotBadge;
            const bar = treasuryBarLayout(badge, W, H, '金 999,999 糧 999,999', '欠薪 9,999');
            const skip = placeSlotSkipButton({ viewW: W, viewH: H, badge, bar: bar.bar, arrears: bar.arrears, blocked: slotSkipBlockedRects(W, H) });
            // 這些矩形原點在左下，換成畫面中心為原點
            const covers = [bar.bar, bar.arrears, skip].filter((r): r is NonNullable<typeof r> => !!r).map((r) => ({ ...r, x: r.x - W / 2, y: r.y - H / 2 }));
            for (let n = 2; n <= 6; n++) {
                for (const s of Object.values(spreadLandscapeFigures(ids(n), W, H))) {
                    for (const fx of [0, 1]) for (const fy of [0, 1]) {
                        const body = bodyOf(s.yard.x + s.yard.w * fx, s.yard.y + s.yard.h * fy, H);
                        covers.forEach((c, i) => assert.isFalse(intersects(body, boxOf(c)), `${W}x${H} n=${n} 被第 ${i} 個右上元件蓋到（人頂 ${Math.round(body.y + body.h)}、元件底 ${Math.round(c.y)}）`));
                    }
                }
            }
        }
    });

    suite.test('橫式 2～6 位＋浮層（信封鈕在右、事件橫條在左下）：身體不進浮層矩形，彼此不重疊，總數不變', () => {
        for (const [W, H] of LANDSCAPE_SIZES) {
            const size = 0.09 * H;
            // 仿 LifeMailEnvelopeLayout 的位置：右側、走動帶內；仿 encounterBarRect：左下、橫條
            const envelope: Rect = { x: W / 2 - 0.12 * W - size, y: -H / 2 + 0.19 * H, w: size, h: size };
            const bar: Rect = { x: -W / 2 + 0.015 * W, y: -H / 2 + 0.03 * H, w: 0.33 * W, h: 0.13 * 0.11 * H };
            const avoid = [envelope, bar];
            for (let n = 2; n <= 6; n++) {
                const spots = spreadLandscapeFigures(ids(n), W, H, undefined, avoid);
                const list = Object.values(spots);
                assert.equals(n, list.length, `${W}x${H} n=${n} 人數變了`);
                for (const s of list) {
                    for (const fx of [0, 1]) for (const fy of [0, 1]) {
                        const body = bodyOf(s.yard.x + s.yard.w * fx, s.yard.y + s.yard.h * fy, H);
                        avoid.forEach((r, i) => assert.isFalse(intersects(body, boxOf(r)), `${W}x${H} n=${n} 走動角落蓋到浮層 ${i}`));
                    }
                    assert.isFalse(intersects(bodyOf(s.x, s.y, H), boxOf(envelope)), `${W}x${H} n=${n} 站位蓋到信封`);
                }
                for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
                    for (const xa of [list[i].yard.x, list[i].yard.x + list[i].yard.w]) for (const xb of [list[j].yard.x, list[j].yard.x + list[j].yard.w])
                        for (const fa of [0, 1]) for (const fb of [0, 1]) {
                            const pa = bodyOf(xa, list[i].yard.y + list[i].yard.h * fa, H);
                            const pb = bodyOf(xb, list[j].yard.y + list[j].yard.h * fb, H);
                            assert.isFalse(bodiesCrowded(pa, pb), `${W}x${H} n=${n} 浮層下重疊`);
                        }
                }
            }
        }
    });

    suite.test('直式 390×844 不變：沿用 spreadStreetPeople，結果與修改前相同（寫死數值）', () => {
        const layout = layoutStreet(390, 844, PORTRAIT_CFG);
        for (const [n, want] of [[3, PORTRAIT_BASELINE_3], [5, PORTRAIT_BASELINE_5]] as const) {
            const people = Array.from({ length: n }, (_, i) => ({ id: `g${i}`, sceneId: PORTRAIT_CFG.venues[i % 6], shown: true }));
            const got = JSON.stringify(spreadStreetPeople(people, layout, 844), roundReplacer);
            assert.equals(want, got, `直式 n=${n} 結果變了`);
        }
    });

    suite.test('直拿 390×844（畫布 1920×4155）：大頭都在開場畫面中段，互不疊、不壓按鈕、橫條、信封與店名牌', () => {
        const w = 1920, h = Math.round(1920 * 844 / 390);
        const ww = longStreetWorldWidth(w, h);
        const band = longStreetFeetBand(ww, h, bigHeadTagPx(h, true), true);
        const fit = longStreetFit(ww, h);
        const panX = (ww - w) / 2; // 進場停在最左邊
        const u = uiUnitH(w, h);
        const bar = encounterBarRect(w, h, u, true);
        const find = layoutFindButton(w, h, []);
        const mail = layoutMailEnvelope(w, h, find, [bar]);
        const overlays = [bar, find, mail, ...layoutBottomRow(w, h, [0.36, 0.3]).others];
        const map = mapJson as unknown as MarketMapFile;
        for (const s of map.shops) {
            const b = signBox(s, '布莊布莊', { w: LONG_STREET.w, h: LONG_STREET.h });
            overlays.push({ x: fit.x + b.x * fit.k + panX, y: fit.y + b.y * fit.k, w: b.w * fit.k, h: b.h * fit.k });
        }
        for (let n = 1; n <= 6; n++) {
            const spots = spreadPortraitHeads(['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n), w, h, ww, band);
            const heads = Object.keys(spots).map((id) => {
                const p = spots[id];
                const d = bigHeadSize(h, true, streetFigureHeight(h, true, p.y));
                return { x: p.x + panX, y: p.y, d };
            });
            assert.isTrue(heads.length === n);
            heads.forEach((a, i) => {
                // 含彈跳高度與腳下名牌
                const r = { x: a.x - a.d / 2, y: a.y - bigHeadTagPx(h, true), w: a.d, h: a.d * 1.14 + bigHeadTagPx(h, true) };
                assert.isTrue(r.x >= -w / 2 && r.x + r.w <= w / 2, `出畫面 ${n}:${i}`);
                assert.isTrue(a.y > -h / 2 + h * 0.3 && a.y + a.d < h * 0.1, '在中段');
                for (const o of overlays) {
                    const hit = r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y;
                    assert.isTrue(!hit, `壓到浮層 ${n}:${i} y=${o.y}`);
                }
                heads.slice(i + 1).forEach((b) => assert.isTrue(Math.hypot(a.x - b.x, a.y - b.y) >= (a.d + b.d) / 2, `大頭重疊 ${n}`));
            });
        }
        // 節慶入口鈕：右下、信封左邊同一排、不壓浮層，也不壓中段的人（含名牌）
        const entry = festivalEntryRect(w, h, find.y + find.h + 12, mail);
        assert.isTrue(entry.x + entry.w < mail.x && entry.y === mail.y && entry.w >= w * 60 / 390);
        for (const o of [bar, find, mail]) {
            assert.isTrue(!(entry.x < o.x + o.w && entry.x + entry.w > o.x && entry.y < o.y + o.h && entry.y + entry.h > o.y), '入口鈕壓到浮層');
        }
        assert.isTrue(entry.y + entry.h < band.bottom - bigHeadTagPx(h, true));
        // 節慶三選一時謎面置中偏上：不壓大按鈕
        const buttons = festivalButtons(w, h, find.y + find.h + 12);
        const clueHalf = buttons[0].w * 0.45;
        assert.isTrue(festivalStageCenter(h).y - clueHalf > buttons[0].y + buttons[0].h);
    });

    return suite;
}
