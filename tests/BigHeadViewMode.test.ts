import { TestSuite, assert } from './TestRunner';
import * as fs from 'fs';
import * as path from 'path';
import { BIGHEAD_VIEW_SWITCH, toggleBattleViewMode } from '../assets/scripts/battle/shared/BigHeadViewMode';

export function createBigHeadViewModeSuite(): TestSuite {
  const suite = new TestSuite('BigHeadViewMode');

  suite.test('開關預設關；關閉時按視角一律斜角（與現行戰場相同）', () => {
    assert.isFalse(BIGHEAD_VIEW_SWITCH.enabled);
    assert.equals('angled', toggleBattleViewMode('angled'));
    assert.equals('angled', toggleBattleViewMode('front'));
  });

  suite.test('開關開：斜角與正面來回切，按兩次回原模式', () => {
    const on = { enabled: true };
    const once = toggleBattleViewMode('angled', on);
    assert.equals('front', once);
    assert.equals('angled', toggleBattleViewMode(once, on));
  });

  suite.test('演出中（busy）不切，維持原模式', () => {
    assert.equals('angled', toggleBattleViewMode('angled', { enabled: true, busy: true }));
    assert.equals('front', toggleBattleViewMode('front', { enabled: true, busy: true }));
  });

  suite.test('視角模組不 import 戰鬥結算、狀態或數值模組：切換只改看的角度', () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'assets/scripts/battle/shared/BigHeadViewMode.ts'), 'utf8');
    assert.isFalse(/\bimport\b[^;]*from\s+['"]/.test(src), '純狀態模組不應有任何 import');
  });

  return suite;
}
