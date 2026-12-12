// 戰場 HUD 固定寬度 Label（按鈕／回合／資源）overflow 鎖定；PROG-2-12046
// 來源：battle-i18n-length-1212.md（ui.battle.* 超長鍵，本批只處理 HUD 固定寬度 Label，不改譯文）
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';
const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

export function createBattleI18nHudShrinkSuite(): TestSuite {
  const suite = new TestSuite('BattleI18nHudShrink');
  const hud = read('assets/scripts/ui/components/BattleHUDComposite.ts');
  const endTurnSkin = JSON.parse(read('assets/resources/ui-spec/skins/action-command-default.json'));
  const bannerSkin = JSON.parse(read('assets/resources/ui-spec/skins/turn-banner-default.json'));

  suite.test('資源：ui.battle.fortress.* 雙方資源條 Label 設為 SHRINK', () => {
    const buildAt = hud.indexOf('this._playerFortressBarLabel = build(');
    assert.isTrue(buildAt > 0);
    // 資源條 Label 在 build 函式內建立，SHRINK 必須在該段（build 呼叫之前）
    const segment = hud.slice(Math.max(0, buildAt - 1200), buildAt);
    assert.contains(segment, 'label.overflow = Label.Overflow.SHRINK');
    assert.contains(hud, "'ui.battle.fortress.ours'");
    assert.contains(hud, "'ui.battle.fortress.enemy'");
  });

  suite.test('按鈕：結束回合 Label 樣式設為 SHRINK', () => {
    assert.equals('SHRINK', endTurnSkin.slots['action.util.endturn.label'].overflow);
  });

  suite.test('回合：回合橫幅文字樣式維持 SHRINK（ui.battle.turn.player／enemy）', () => {
    assert.equals('SHRINK', bannerSkin.slots['turnBanner.label'].overflow);
  });

  return suite;
}
