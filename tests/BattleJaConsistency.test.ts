// 戰場 ja 語系一致性鎖定（PROG-2-12074）：battle.* / ui.battle.* 的 ja 值不得含繁體專用字，
// 同一技能的名稱與說明譯名要一致，且不得殘留中文說明。
import { assert, TestSuite } from './TestRunner';
import { readFileSync } from 'fs';
import { join } from 'path';

const ja: Record<string, string> = JSON.parse(readFileSync(join(__dirname, '..', 'assets/resources/i18n/ja.json'), 'utf8'));
// 繁體專用字（日文用新字體或不用），例如「陷陣營」應為「陥陣営」
// 日文常用漢字中沒有的繁體字（獲、個、還、傷、護等日文同形，不列入）
const BAN = '陷單戰擊體與點會這為們裡讓號';
const battleKeys = Object.keys(ja).filter(k => k.startsWith('battle.') || k.startsWith('ui.battle.'));

export function createBattleJaConsistencySuite(): TestSuite {
  const suite = new TestSuite('BattleJaConsistency');

  suite.test('battle ja 鍵不含繁體專用字', () => {
    const bad = battleKeys.filter(k => [...BAN].some(c => ja[k].includes(c))).map(k => `${k}=${ja[k]}`);
    assert.equals(0, bad.length, bad.join('\n'));
  });

  suite.test('技能名稱與說明譯名一致（說明含「名稱」）', () => {
    const pairs = ['zhang-fei-roar', 'zhuge-liang-storm', 'tally-fire-chain', 'tally-wei-zhen-hua-xia', 'insp-haste', 'mentor-slow',
      'mentor-morale', 'insp-night-raid', 'diao-chan-charm', 'sima-yi-shadow', 'liu-bei-rally', 'guan-yu-slash', 'tally-link', 'tally-changban-push'];
    const bad = pairs.filter(id => !ja[`battle.skill_effect.${id}`].includes(ja[`battle.skill_name.${id}`]));
    assert.equals(0, bad.length, bad.join(','));
  });

  suite.test('tally-link／tally-changban-push 說明已是日文（含假名或日文名稱）', () => {
    assert.contains(ja['battle.skill_effect.tally-link'], '連環の痛み');
    assert.contains(ja['battle.skill_effect.tally-changban-push'], '長坂の衝撃');
  });

  suite.test('術語統一：不再出現舊寫法', () => {
    const joined = battleKeys.map(k => ja[k]).join('\n');
    for (const old of ['クリティカル', '護盾', '保底券', '合攻', '敵方', '味方軍', '場面戦法', '出兵口', '陷陣']) {
      assert.isTrue(!joined.includes(old), `殘留舊術語 ${old}`);
    }
  });

  suite.test('battle.log.unit_damage：變數齊全且 {2}（暴擊標記）緊接在傷害數字前', () => {
    const v = ja['battle.log.unit_damage'];
    for (let i = 0; i <= 6; i++) assert.contains(v, `{${i}}`);
    assert.contains(v, '{2}{3}');
  });

  return suite;
}
