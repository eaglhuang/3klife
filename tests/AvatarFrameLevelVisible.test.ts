/**
 * AvatarFrameLevelVisible.test.ts — 頭像框角落等級數字是否畫（#5374，等級無效整塊不畫）
 *
 * 只測純函式 avatarFrameLevelVisible：typeof number、Number.isInteger、> 0。
 * 0、負數、小數、null、undefined、NaN → 不畫；1 與 5 → 畫。
 */
import { assert, TestSuite } from './TestRunner';
import { avatarFrameLevelVisible } from '../assets/scripts/ui/core/AvatarFrameModel';

export function createAvatarFrameLevelVisibleSuite(): TestSuite {
  const suite = new TestSuite('AvatarFrameLevelVisible (角落等級數字顯示規則)');

  suite.test('等級 0 不畫', () => {
    assert.isTrue(!avatarFrameLevelVisible(0), '0 不應畫');
  });

  suite.test('等級負數（-1）不畫', () => {
    assert.isTrue(!avatarFrameLevelVisible(-1), '-1 不應畫');
  });

  suite.test('等級小數（1.5）不畫', () => {
    assert.isTrue(!avatarFrameLevelVisible(1.5), '1.5 不應畫');
  });

  suite.test('等級 null 不畫', () => {
    assert.isTrue(!avatarFrameLevelVisible(null), 'null 不應畫');
  });

  suite.test('等級 undefined 不畫', () => {
    assert.isTrue(!avatarFrameLevelVisible(undefined), 'undefined 不應畫');
  });

  suite.test('等級 NaN 不畫', () => {
    assert.isTrue(!avatarFrameLevelVisible(NaN), 'NaN 不應畫');
  });

  suite.test('等級 1 畫', () => {
    assert.isTrue(avatarFrameLevelVisible(1), '1 應畫');
  });

  suite.test('等級 5 畫', () => {
    assert.isTrue(avatarFrameLevelVisible(5), '5 應畫');
  });

  return suite;
}
