/**
 * BattlePinchZoom — 手機直拿戰場雙指縮放純計算（倍率夾限、以中點為錨、距離換算）。
 *
 * 覆蓋：最小倍率不超過 1、上限 1.6、距離換算與夾限、錨點下的棋盤點縮放前後不動、中點與距離換算。
 *
 * Unity 對照：像測一個 ScrollRect 的縮放數學，不需要場景。
 */
import { assert, TestSuite } from './TestRunner';
import { NO_ZOOM, type ScreenZoom } from '../assets/scripts/battle/shared/DuelStaging';
import {
    PINCH_ZOOM_MAX, atPinchZoomMin, centeredZoom, clampZoomToBoard, clampPinchZoom, midpointFraction, pinchScaleFor, pinchZoomAt, pinchZoomMin,
} from '../assets/scripts/battle/shared/BattlePinchZoom';

import { touchDistance } from '../assets/scripts/battle/views/PhonePortraitBoard';
const r6 = (n: number): number => Math.round(n * 1e6) / 1e6;

/** 畫面上的位置：棋盤點 xb 在倍率 z 下落在哪裡 */
const screenX = (z: ScreenZoom, xb: number): number => z.s * xb + z.tx;
const screenY = (z: ScreenZoom, yb: number): number => z.s * yb + z.ty;

export function createBattlePinchZoomSuite(): TestSuite {
    const suite = new TestSuite('BattlePinchZoom (手機戰場雙指縮放 純計算)');

    suite.test('最小倍率：棋盤寬進得了畫面；不超過預設 1', () => {
        assert.equals(1, pinchZoomMin(0.5));
        assert.equals(0.768, r6(pinchZoomMin(1.25)));
        assert.equals(1, pinchZoomMin(0));
        assert.equals(1, pinchZoomMin(Number.NaN));
    });

    suite.test('倍率夾限：上限 1.6，下限為最小倍率，非有限數回 1', () => {
        assert.equals(PINCH_ZOOM_MAX, clampPinchZoom(3, 0.5));
        assert.equals(1, clampPinchZoom(0.1, 0.5));
        assert.equals(0.768, r6(clampPinchZoom(0.1, 1.25)));
        assert.equals(1, clampPinchZoom(Number.POSITIVE_INFINITY, 0.5));
        assert.equals(1.2, r6(clampPinchZoom(1.2, 0.5)));
    });

    suite.test('距離換算：兩指拉開一倍就放大一倍（再夾限）', () => {
        assert.equals(1.2, r6(pinchScaleFor(1, 100, 120, 0.5)));
        assert.equals(PINCH_ZOOM_MAX, pinchScaleFor(1, 100, 500, 0.5));
        assert.equals(1, pinchScaleFor(1, 100, 10, 0.5));
        assert.equals(1, pinchScaleFor(1, 0, 50, 0.5));
    });

    suite.test('錨點縮放：錨點底下的棋盤點縮放前後落在同一個螢幕位置', () => {
        const anchor = { x: 0.5, y: 0.5 };
        const z = pinchZoomAt(NO_ZOOM, anchor, 1.6);
        assert.equals(1.6, z.s);
        assert.equals(0.5, r6(screenX(z, 0.5)));
        assert.equals(0.5, r6(screenY(z, 0.5)));
    });

    suite.test('錨點縮放：已放大過再換倍率，錨點仍不動', () => {
        const prev: ScreenZoom = { s: 2, tx: -0.5, ty: 0 };
        const anchor = { x: 0.25, y: 0.5 };
        const before = screenX(prev, (anchor.x - prev.tx) / prev.s);
        const z = pinchZoomAt(prev, anchor, 1);
        assert.equals(r6(anchor.x), r6(screenX(z, (anchor.x - prev.tx) / prev.s)));
        assert.equals(r6(anchor.x), r6(before));
        assert.equals(r6(anchor.y), r6(screenY(z, (anchor.y - prev.ty) / prev.s)));
    });

    suite.test('中點與距離：螢幕座標換成比例座標（y 向上）；寬高無效回 null', () => {
        const m = midpointFraction({ x: 100, y: 100 }, { x: 300, y: 300 }, 400, 400);
        assert.equals(0.5, m?.x ?? -1);
        assert.equals(0.5, m?.y ?? -1);
        assert.equals(null, midpointFraction({ x: 0, y: 0 }, { x: 1, y: 1 }, 0, 400));
        assert.equals(5, touchDistance({ x: 0, y: 0 }, { x: 3, y: 4 }));
    });

    suite.test('整盤下限：375 寬、全棋盤 420 寬時下限小於 1，整盤四角都在畫面內', () => {
        const w = 420 / 375;
        const s = pinchZoomMin(w);
        assert.isTrue(s < 1);
        assert.isTrue(atPinchZoomMin(s, w));
        const cx = 0.6;
        const cy = 0.4;
        const z = centeredZoom(s, cx, cy);
        const left = screenX(z, cx - w / 2);
        const right = screenX(z, cx + w / 2);
        assert.isTrue(left >= 0 && right <= 1);
        assert.equals(0.5, r6((left + right) / 2));
        const bottom = screenY(z, cy - 0.3);
        const top = screenY(z, cy + 0.3);
        assert.isTrue(bottom >= 0 && top <= 1);
        assert.equals(0.5, r6(screenY(z, cy)));
    });

    suite.test('整盤下限：未到下限時不算到最小', () => {
        assert.isTrue(!atPinchZoomMin(1, 1.12));
        assert.isTrue(atPinchZoomMin(1, 0.5));
    });

    suite.test('375x812 直拿：中點換算為 UI 座標，正中間是 (0.5, 0.5)，y 不翻轉', () => {
        const m = midpointFraction({ x: 187.5, y: 406 }, { x: 187.5, y: 406 }, 375, 812);
        assert.equals(0.5, r6(m?.x ?? -1));
        assert.equals(0.5, r6(m?.y ?? -1));
        const low = midpointFraction({ x: 0, y: 0 }, { x: 0, y: 0 }, 375, 812);
        assert.equals(0, low?.y ?? -1);
    });

    suite.test('375x812 直拿：放大到 1.6、錨點在左上，錨點下的棋盤點不動，棋盤中心仍在畫面內', () => {
        const anchor = midpointFraction({ x: 75, y: 650 }, { x: 75, y: 650 }, 375, 812);
        assert.isTrue(anchor !== null);
        const a = anchor ?? { x: 0, y: 0 };
        const z0: ScreenZoom = NO_ZOOM;
        const z1 = clampZoomToBoard(pinchZoomAt(z0, a, PINCH_ZOOM_MAX), 0.5, 0.5);
        assert.equals(r6(a.x), r6(screenX(pinchZoomAt(z0, a, PINCH_ZOOM_MAX), a.x)));
        const cxOn = screenX(z1, 0.5);
        const cyOn = screenY(z1, 0.5);
        assert.isTrue(cxOn >= 0.2 && cxOn <= 0.8);
        assert.isTrue(cyOn >= 0.2 && cyOn <= 0.8);
    });

    suite.test('夾限：平移被推到極端時，棋盤中心會被拉回畫面內', () => {
        const z = clampZoomToBoard({ s: 1.6, tx: -2, ty: 2 }, 0.5, 0.5);
        assert.equals(r6(screenX(z, 0.5)), 0.2);
        assert.equals(r6(screenY(z, 0.5)), 0.8);
    });

    return suite;
}
