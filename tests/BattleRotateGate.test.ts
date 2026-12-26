import { TestSuite, assert } from './TestRunner';
import { Node } from 'cc';
import { isResultNodeOpen, setRotateOverlaySuppressor, shouldShowRotateOverlay } from '../assets/scripts/ui/core/RotateOverlaySuppress';
import { needsRotate, shouldShowRotateGate } from '../assets/scripts/battle/views/BattleRotateGate';
import { PHONE_PORTRAIT_SWITCH } from '../assets/scripts/core/systems/BattlePhoneLayout';

export function createBattleRotateGateSuite(): TestSuite {
  const suite = new TestSuite('BattleRotateGate');

  suite.test('直拿平板才要轉橫；手機有直拿版面、轉橫後都放行', () => {
    assert.isTrue(needsRotate(820, 1180, true));
    assert.isTrue(!needsRotate(1180, 820, true));
    assert.isTrue(!needsRotate(390, 844, true));
    assert.isTrue(!needsRotate(844, 390, true));
  });

  suite.test('直拿開關關掉時，手機照舊要轉橫', () => {
    PHONE_PORTRAIT_SWITCH.enabled = false;
    try { assert.isTrue(needsRotate(390, 844, true)); } finally { PHONE_PORTRAIT_SWITCH.enabled = true; }
  });

  suite.test('桌面窄視窗與尺寸未就緒不擋', () => {
    assert.isTrue(!needsRotate(390, 844, false));
    assert.isTrue(!needsRotate(0, 0, true));
  });

  const base = { needsRotate: true, continuedThisBattle: false, resultOpen: false, battleEnded: false };
  suite.test('需要轉橫且沒被關過就顯示', () => {
    assert.isTrue(shouldShowRotateGate(base));
  });
  suite.test('同場按過仍要繼續或先不打就不再出現', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, continuedThisBattle: true }));
  });
  suite.test('結算頁開著不顯示', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, resultOpen: true }));
  });
  suite.test('戰鬥已結束不顯示', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, battleEnded: true }));
  });
  suite.test('不需轉橫就不顯示；下一場狀態重置後會再顯示', () => {
    assert.isTrue(!shouldShowRotateGate({ ...base, needsRotate: false }));
    assert.isTrue(shouldShowRotateGate({ ...base, continuedThisBattle: false }));
  });

  // 實際結算頁：Canvas/Popup 節點（掛 ResultPopupComposite），顯示時 active=true
  const makePopup = (): Node => {
    const n = new Node('Popup');
    Object.defineProperty(n, 'isValid', { get: () => true });
    Object.defineProperty(n, 'activeInHierarchy', { get: () => n.active });
    n.active = false;
    return n;
  };
  suite.test('方向管理器轉橫遮罩：橫式開打→結算顯示→轉直，不顯示', () => {
    const popup = makePopup();
    let ended = false;
    setRotateOverlaySuppressor(() => isResultNodeOpen(popup) || ended);
    try {
      assert.isTrue(!shouldShowRotateOverlay(false, false)); // 橫式
      ended = true; popup.active = true; // 打完、結算顯示
      assert.isTrue(!shouldShowRotateOverlay(true, false)); // 轉直
    } finally { setRotateOverlaySuppressor(null); }
  });
  suite.test('方向管理器轉橫遮罩：結算關閉後再轉直，照常顯示', () => {
    const popup = makePopup();
    setRotateOverlaySuppressor(() => isResultNodeOpen(popup));
    try {
      popup.active = true;
      assert.isTrue(!shouldShowRotateOverlay(true, false));
      popup.active = false; // 關閉結算（重打）
      assert.isTrue(shouldShowRotateOverlay(true, false));
      assert.isTrue(!shouldShowRotateOverlay(true, true)); // 按過仍要繼續仍不顯示
    } finally { setRotateOverlaySuppressor(null); }
  });
  suite.test('未註冊抑制器（大廳等）轉直照常顯示', () => {
    assert.isTrue(shouldShowRotateOverlay(true, false));
  });

  return suite;
}
