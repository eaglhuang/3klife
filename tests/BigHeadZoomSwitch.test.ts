import { TestSuite, assert } from './TestRunner';
import { bigHeadZoomShow, BIGHEAD_ZOOM_SWITCH } from '../assets/scripts/battle/shared/BigHeadZoomSwitch';

export const BigHeadZoomSwitchSuite = new TestSuite('BigHeadZoomSwitch');

const MIN = 1;
const MAX = 1.6;

BigHeadZoomSwitchSuite.test('開關預設關閉', () => {
  assert.equals(BIGHEAD_ZOOM_SWITCH.enabled, false);
});

BigHeadZoomSwitchSuite.test('關閉時沿用 prev，不自動換', () => {
  assert.equals(bigHeadZoomShow(MAX, MIN, MAX, 'head', false), 'head');
  assert.equals(bigHeadZoomShow(MIN, MIN, MAX, 'full', false), 'full');
  assert.equals(bigHeadZoomShow(1.3, MIN, MAX, null, false), 'head');
});

BigHeadZoomSwitchSuite.test('開啟：最小顯示大頭，最大顯示全身', () => {
  assert.equals(bigHeadZoomShow(MIN, MIN, MAX, null, true), 'head');
  assert.equals(bigHeadZoomShow(MAX, MIN, MAX, 'head', true), 'full');
  assert.equals(bigHeadZoomShow(MIN - 0.5, MIN, MAX, 'full', true), 'head');
  assert.equals(bigHeadZoomShow(MAX + 1, MIN, MAX, 'head', true), 'full');
});

BigHeadZoomSwitchSuite.test('遲滯：中間區維持 prev', () => {
  // frac = (zoom-1)/0.6；0.4 與 0.6 之間為遲滯區，zoom 1.3 = frac 0.5
  assert.equals(bigHeadZoomShow(1.3, MIN, MAX, 'head', true), 'head');
  assert.equals(bigHeadZoomShow(1.3, MIN, MAX, 'full', true), 'full');
  assert.equals(bigHeadZoomShow(1.3, MIN, MAX, null, true), 'head');
});

BigHeadZoomSwitchSuite.test('門檻：進全身 ≥ enterFrac，退回 ≤ exitFrac', () => {
  // enterFrac 0.6 → zoom 1.36；exitFrac 0.4 → zoom 1.24
  assert.equals(bigHeadZoomShow(1.37, MIN, MAX, 'head', true), 'full');
  assert.equals(bigHeadZoomShow(1.35, MIN, MAX, 'head', true), 'head');
  assert.equals(bigHeadZoomShow(1.23, MIN, MAX, 'full', true), 'head');
  assert.equals(bigHeadZoomShow(1.25, MIN, MAX, 'full', true), 'full');
});

BigHeadZoomSwitchSuite.test('來回微抖不翻面（遲滯）', () => {
  let prev: 'full' | 'head' | null = 'head';
  const seq = [1.30, 1.33, 1.31, 1.34, 1.30, 1.32];
  for (const z of seq) {
    prev = bigHeadZoomShow(z, MIN, MAX, prev, true);
    assert.equals(prev, 'head');
  }
});

BigHeadZoomSwitchSuite.test('異常輸入不拋錯', () => {
  assert.equals(bigHeadZoomShow(NaN, MIN, MAX, 'full', true), 'full');
  assert.equals(bigHeadZoomShow(1.2, MAX, MIN, null, true), 'head');
  assert.equals(bigHeadZoomShow(1.2, MIN, MIN, null, true), 'head');
});

export default BigHeadZoomSwitchSuite;
