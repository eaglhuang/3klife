import { TestSuite, assert } from './TestRunner';
import {
  PORTRAIT_BATTLE_CAMERA_SWITCH,
  clampPortraitPan,
  dragPortraitPan,
  portraitBattleBlocksRotate,
  portraitPanLimit,
  battleCameraFovForAspect,
  PORTRAIT_BATTLE_MAX_FOV_DEG,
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

  suite.test('橫式與無效長寬比維持原視角，直式加大且不超過上限', () => {
    assert.equals(30, battleCameraFovForAspect(30, 16 / 9));
    assert.equals(30, battleCameraFovForAspect(30, 1));
    assert.equals(30, battleCameraFovForAspect(30, 0));
    const w = battleCameraFovForAspect(30, 9 / 16);
    assert.isTrue(w > 30 && w <= PORTRAIT_BATTLE_MAX_FOV_DEG);
    assert.equals(PORTRAIT_BATTLE_MAX_FOV_DEG, battleCameraFovForAspect(30, 375 / 812));
  });

  return suite;
}

import {
  PORTRAIT_PAN_IDLE,
  beginPortraitPan,
  endPortraitPan,
  stepPortraitPan,
} from '../assets/scripts/battle/shared/PortraitBattleCamera';
import { ResolutionPolicy } from 'cc';
import { resolveResolutionPolicy } from '../assets/scripts/ui/core/AdaptiveResolution';

export function createPortraitPanSuite(): TestSuite {
  const suite = new TestSuite('PortraitBattlePan');

  suite.test('只從空白棋盤開始；部署拖曳中或按在非空白處不平移', () => {
    assert.equals(PORTRAIT_PAN_IDLE.phase, beginPortraitPan(0, 0, false, false).phase);
    assert.equals('idle', beginPortraitPan(0, 0, true, true).phase);
    assert.equals('pending', beginPortraitPan(0, 0, true, false).phase);
  });

  suite.test('移動未超過 10px 不平移；超過後才跟手，只回報橫向增量', () => {
    let g = beginPortraitPan(100, 100, true, false);
    let r = stepPortraitPan(g, 105, 100);
    assert.equals(0, r.deltaX);
    r = stepPortraitPan(r.gesture, 130, 160);
    assert.equals(30, r.deltaX);
    assert.equals('panning', r.gesture.phase);
    r = stepPortraitPan(r.gesture, 120, 400);
    assert.equals(-10, r.deltaX);
  });

  suite.test('放手即結束，沒有慣性', () => {
    const g = beginPortraitPan(0, 0, true, false);
    assert.equals('idle', endPortraitPan(stepPortraitPan(g, 50, 0).gesture).phase);
  });

  suite.test('戰場直屏策略：開時強制 FIXED_HEIGHT，關時沿用窄視窗規則，橫屏與全站不變', () => {
    assert.equals(ResolutionPolicy.FIXED_HEIGHT, resolveResolutionPolicy(390, 844, 1920, 1080, true));
    assert.equals(ResolutionPolicy.FIXED_WIDTH, resolveResolutionPolicy(390, 844, 1920, 1080, false));
    assert.equals(ResolutionPolicy.FIXED_HEIGHT, resolveResolutionPolicy(1920, 1080, 1920, 1080, false));
  });

  return suite;
}
