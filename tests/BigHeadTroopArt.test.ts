import { TestSuite, assert } from './TestRunner';
import { bigHeadTroopArtPath, BIGHEAD_TROOP_TYPES } from '../assets/scripts/battle/shared/BigHeadTroopArt';
import { TroopType } from '../assets/scripts/shared/CommonEnums';

export const BigHeadTroopArtSuite = new TestSuite('BigHeadTroopArt');

BigHeadTroopArtSuite.test('五種試作兵種對應藍／紅路徑', () => {
  assert.equals(bigHeadTroopArtPath('cavalry', false), 'ui/battle-atlas/battle_bighead_troop_cavalry_blue');
  assert.equals(bigHeadTroopArtPath('cavalry', true), 'ui/battle-atlas/battle_bighead_troop_cavalry_red');
  assert.equals(bigHeadTroopArtPath('infantry', false), 'ui/battle-atlas/battle_bighead_troop_infantry_blue');
  assert.equals(bigHeadTroopArtPath('shield', true), 'ui/battle-atlas/battle_bighead_troop_shield_red');
  assert.equals(bigHeadTroopArtPath('archer', false), 'ui/battle-atlas/battle_bighead_troop_archer_blue');
  assert.equals(bigHeadTroopArtPath('pikeman', true), 'ui/battle-atlas/battle_bighead_troop_pikeman_red');
});

BigHeadTroopArtSuite.test('其他兵種回 null', () => {
  assert.equals(bigHeadTroopArtPath('engineer', false), null);
  assert.equals(bigHeadTroopArtPath('medic', true), null);
  assert.equals(bigHeadTroopArtPath('navy', false), null);
  assert.equals(bigHeadTroopArtPath('', false), null);
  assert.equals(bigHeadTroopArtPath('CAVALRY', false), null);
});

BigHeadTroopArtSuite.test('支援清單的鍵與遊戲 TroopType 列舉值一致', () => {
  const expected = [TroopType.Cavalry, TroopType.Infantry, TroopType.Shield, TroopType.Archer, TroopType.Pikeman] as string[];
  assert.equals(BIGHEAD_TROOP_TYPES.length, 5);
  for (const t of expected) assert.isTrue((BIGHEAD_TROOP_TYPES as readonly string[]).includes(t), `缺 ${t}`);
});

export default BigHeadTroopArtSuite;
