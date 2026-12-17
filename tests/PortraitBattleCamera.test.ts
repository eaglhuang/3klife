import { TestSuite, assert } from './TestRunner';
import {
  PORTRAIT_BATTLE_CAMERA_SWITCH,
  clampPortraitPan,
  dragPortraitPan,
  portraitBattleBlocksRotate,
  portraitPanLimit,
} from '../assets/scripts/battle/shared/PortraitBattleCamera';

export function createPortraitBattleCameraSuite(): TestSuite {
  const suite = new TestSuite('PortraitBattleCamera');

  suite.test('開關預設關，直拿仍擋轉橫', () => {
    assert.isFalse(PORTRAIT_BATTLE_CAMERA_SWITCH.enabled);
    assert.isTrue(portraitBattleBlocksRotate(true, 390, 844));
    assert.isFalse(portraitBattleBlocksRotate(true, 844, 390));
    assert.isFalse(portraitBattleBlocksRotate(false, 390, 844));
  });

  suite.test('世界寬不超過視口時不能滑', () => {
    assert.equals(0, portraitPanLimit(800, 900));
    assert.equals(0, portraitPanLimit(800, 800));
    assert.equals(0, portraitPanLimit(0, 390));
  });

  suite.test('世界寬超出視口時，單側可滑距離為超出量的一半', () => {
    assert.equals(305, portraitPanLimit(1000, 390));
  });

  suite.test('平移夾限，不露邊', () => {
    assert.equals(0, clampPortraitPan(0, 0));
    assert.equals(100, clampPortraitPan(250, 100));
    assert.equals(-100, clampPortraitPan(-250, 100));
    assert.equals(40, clampPortraitPan(40, 100));
  });

  suite.test('拖曳往右，攝影機往左，結果夾限', () => {
    assert.equals(-10, dragPortraitPan(0, 10, 1, 100));
    assert.equals(-100, dragPortraitPan(0, 500, 1, 100));
    assert.equals(100, dragPortraitPan(0, -500, 1, 100));
  });

  return suite;
}
