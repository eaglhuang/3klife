/**
 * AvatarFrameModelPicker.test.ts — 武將名單格子改用 AvatarFrame 的開關與選擇（頭像框 PR #5364）
 *
 * 只測純函式：開關預設關、開啟時格子用 AvatarFrame、關閉時維持原 GeneralRingAvatar。
 * GeneralPickerSheet 依賴 cc，不在此測；它只讀 pickerCellAvatarKind 的結果。
 */
import { assert, TestSuite } from './TestRunner';
import type { GeneralConfig } from '../assets/scripts/core/models/GeneralUnit';
import {
    isAvatarFramePickerEnabled,
    pickerCellAvatarKind,
    pickerCellFrameView,
    setAvatarFramePickerEnabled,
} from '../assets/scripts/ui/core/AvatarFrameModel';

const LU_BU = { id: 'lu_bu', name: '呂布', str: 95, lea: 60, int: 30, pol: 20, cha: 40, learnedTraits: [] } as unknown as GeneralConfig;

export function createAvatarFrameModelPickerSuite(): TestSuite {
  const suite = new TestSuite('AvatarFrameModelPicker (武將名單格子 AvatarFrame 開關)');

  suite.test('開關預設為關（無 location 環境、未手動設定）', () => {
    setAvatarFramePickerEnabled(null);
    assert.isTrue(!isAvatarFramePickerEnabled(), '預設應為關');
  });

  suite.test('開關開啟時，名單格子使用 AvatarFrame', () => {
    setAvatarFramePickerEnabled(true);
    try {
      assert.isTrue(isAvatarFramePickerEnabled(), '手動開');
      assert.equals('frame', pickerCellAvatarKind(isAvatarFramePickerEnabled()), '開啟時應為 frame');
    } finally {
      setAvatarFramePickerEnabled(null);
    }
  });

  suite.test('開關關閉時，名單格子維持原 GeneralRingAvatar', () => {
    setAvatarFramePickerEnabled(false);
    try {
      assert.isTrue(!isAvatarFramePickerEnabled(), '手動關');
      assert.equals('ring', pickerCellAvatarKind(isAvatarFramePickerEnabled()), '關閉時應為 ring');
      assert.equals('ring', pickerCellAvatarKind(false), '純函式 false 應為 ring');
    } finally {
      setAvatarFramePickerEnabled(null);
    }
  });

  suite.test('手動設定優先於預設，設回 null 即回到預設關', () => {
    setAvatarFramePickerEnabled(true);
    assert.isTrue(isAvatarFramePickerEnabled(), '手動開優先');
    setAvatarFramePickerEnabled(null);
    assert.isTrue(!isAvatarFramePickerEnabled(), '設回 null 應為預設關');
  });

  suite.test('格子資料：武將 id 原樣帶入，將階當等級，名字不傳（由格子 Label 顯示）', () => {
    const view = pickerCellFrameView({ id: LU_BU.id, tier: 5 });
    assert.equals('lu_bu', view.generalId);
    assert.equals(5, view.level);
    assert.equals(null, view.name);
  });

  return suite;
}
