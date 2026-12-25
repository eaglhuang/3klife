// 孫策步戰 Spine 接線（r3 骨架，私有素材不進倉庫）：旗標預設關閉＝維持立牌；旗標開且動作齊＝用骨架；動作缺＝退回立牌。
// 純資料測試，不載入引擎、不讀素材檔。動作清單取自 spine-trial grok/q_cx_sun_ce_battle_spine_r3（commit e8a631a7）的 sun_ce.json。
import { strict as assert } from 'assert';
import { ActionClip, UnitAction } from '../assets/scripts/battle/shared/UnitPresentationCore';
import {
  generalSpineConfig, isSunCeSpineEnabled, setSunCeSpineEnabled, UnitSpineConfig,
} from '../assets/scripts/battle/shared/UnitPresentationConfig';
import { resolveUnitClipName } from '../assets/scripts/battle/shared/SoldierClipFallback';
import { TestSuite } from './TestRunner';

/** r3 骨架實際動作名（9 個）。 */
const R3_ANIMATIONS = ['idle', 'dash_in', 'retreat', 'duel_attack', 'hit', 'dodge', 'fall', 'walk', 'walk_in_place'];
const ACTIONS: UnitAction[] = ['idle', 'move', 'retreat', 'attack', 'hit', 'dodge', 'fall'];

/** 與 SpineGeneralOverlay.load 的缺動作判定相同：回傳骨架缺少的第一個動作名，全齊回傳 null。 */
function firstMissingClip(config: UnitSpineConfig, animations: readonly string[]): string | null {
  const has = (name: string): boolean => animations.includes(name);
  for (const action of ACTIONS) {
    const clip: ActionClip = config.clips[action];
    const name = resolveUnitClipName(config.path, action, clip, has);
    if (!has(name)) return name;
  }
  return null;
}

export function createSunCeSpineWiringSuite(): TestSuite {
  const suite = new TestSuite('SunCeSpineWiring');

  suite.test('旗標預設關閉：孫策回傳 null（立牌），且與加入前行為相同', () => {
    setSunCeSpineEnabled(null);
    assert.equal(isSunCeSpineEnabled(), false);
    assert.equal(generalSpineConfig('sun-ce'), null);
    assert.equal(generalSpineConfig('sun-ce', 'sun_ce', 2), null, '騎術武將也不可繞過旗標');
    assert.notEqual(generalSpineConfig('lu-bu'), null, '其他武將不受影響');
  });

  suite.test('旗標開：孫策用 r3 骨架路徑與步戰設定；關掉後回到立牌', () => {
    setSunCeSpineEnabled(true);
    try {
      const config = generalSpineConfig('sun-ce', 'sun_ce');
      assert.ok(config, '旗標開時應有骨架設定');
      assert.equal(config!.path, 'spine/generals/sun_ce/sun_ce');
      assert.equal(config!.mirrorSkin, 'hand_mirror');
      assert.equal(config!.footOffset.x, 4.5);
    } finally {
      setSunCeSpineEnabled(null);
    }
    assert.equal(generalSpineConfig('sun-ce'), null, '回到預設後立即恢復立牌');
  });

  suite.test('旗標開且動作齊：所有動作都在 r3 動作清單內，覆蓋檢查通過', () => {
    setSunCeSpineEnabled(true);
    try {
      const config = generalSpineConfig('sun-ce')!;
      for (const action of ACTIONS) {
        const name = config.clips[action].name;
        assert.ok(R3_ANIMATIONS.includes(name), `${action} 對到 ${name}，r3 沒有此動作`);
      }
      assert.equal(firstMissingClip(config, R3_ANIMATIONS), null);
      assert.equal(config.clips.move.name, 'walk', '孫策前進用走路');
      assert.equal(firstMissingClip(config, R3_ANIMATIONS.filter(n => n !== 'walk')), null, '沒有走路時退回衝刺');
      assert.equal(generalSpineConfig('lu-bu')!.clips.move.name, 'dash_in', '其他武將不變');
    } finally {
      setSunCeSpineEnabled(null);
    }
  });

  suite.test('旗標開但動作缺：覆蓋檢查回報缺的動作（載入流程據此退回立牌）', () => {
    setSunCeSpineEnabled(true);
    try {
      const config = generalSpineConfig('sun-ce')!;
      const withoutDodge = R3_ANIMATIONS.filter(n => n !== 'dodge');
      assert.equal(firstMissingClip(config, withoutDodge), 'dodge');
      const withoutIdle = R3_ANIMATIONS.filter(n => n !== 'idle');
      assert.equal(firstMissingClip(config, withoutIdle), 'idle');
    } finally {
      setSunCeSpineEnabled(null);
    }
  });

  suite.test('網址旗標與程式旗標優先序：程式設定高於網址，null 回到預設', () => {
    setSunCeSpineEnabled(false);
    assert.equal(isSunCeSpineEnabled(), false);
    setSunCeSpineEnabled(true);
    assert.equal(isSunCeSpineEnabled(), true);
    setSunCeSpineEnabled(null);
    assert.equal(isSunCeSpineEnabled(), false);
  });

  return suite;
}
