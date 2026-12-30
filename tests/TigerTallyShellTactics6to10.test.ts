import { Faction, GAME_CONFIG, TroopType } from '../assets/scripts/core/config/Constants';
import { TroopUnit } from '../assets/scripts/core/models/TroopUnit';
import { TIGER_TALLY_SPEC_TACTICS, resolveTallyTemplateId } from '../assets/scripts/core/config/TigerTallySpecTactics';
import { resolveBattleSkillProfile } from '../assets/scripts/battle/skills/BattleSkillProfiles';
import { BattleSkillTargetMode } from '../assets/scripts/shared/SkillRuntimeContract';
import {
  advanceTallyCombo,
  applyTallyDefection,
  extraAttackHitsOf,
  tallyBackRowDamageMultiplierOf,
  tallyComboDamageMultiplierOf,
  tallyDeathConfusionOf,
  tallyDefensePenetrationOf,
} from '../assets/scripts/battle/shared/TallyPassive';
import { TestSuite, assert } from './TestRunner';

function unit(id: string, faction: Faction, tally?: string, depth = 0): TroopUnit {
  const u = new TroopUnit(id, TroopType.Infantry, faction, { hp: 100, attack: 30, defense: 20, moveRange: 1, attackRange: 1 });
  u.depth = depth;
  if (tally) u.tallyTemplateId = tally;
  return u;
}

const ENEMY_EDGE = GAME_CONFIG.GRID_DEPTH - 1;

export function createTigerTallyShellTactics6to10Suite(): TestSuite {
  const suite = new TestSuite('TigerTallyShellTactics6to10 (名將專屬殼戰法 6～10 條 PROG-2-10891)');

  suite.test('止啼符：突襲招式可施放，敵方後排兩列 ×1.5、前方不加成', () => {
    const profile = resolveBattleSkillProfile('tally-zhi-ti');
    assert.isTrue(!!profile && profile.pendingEffect !== true, '止啼招式應已實作');
    assert.equals('damage', profile!.effectKind);
    assert.equals(BattleSkillTargetMode.EnemySingle, profile!.targetMode);
    assert.equals(1, profile!.maxTargets);

    const zhangLiao = unit('zl', Faction.Player, 'tiger-tally-zhi-ti-fu');
    assert.equals(1.5, tallyBackRowDamageMultiplierOf(zhangLiao, unit('e1', Faction.Enemy, undefined, ENEMY_EDGE)));
    assert.equals(1.5, tallyBackRowDamageMultiplierOf(zhangLiao, unit('e2', Faction.Enemy, undefined, ENEMY_EDGE - 1)));
    assert.equals(1, tallyBackRowDamageMultiplierOf(zhangLiao, unit('e3', Faction.Enemy, undefined, ENEMY_EDGE - 2)));
    // 沒有止啼符的部隊不加成
    assert.equals(1, tallyBackRowDamageMultiplierOf(unit('x', Faction.Player), unit('e4', Faction.Enemy, undefined, ENEMY_EDGE)));
  });

  suite.test('工甲符：連弩招式可施放，穿透 30% 防禦；連擊每層 +20%，封頂 2 層（+40%）', () => {
    const profile = resolveBattleSkillProfile('tally-gong-jia');
    assert.isTrue(!!profile && profile.pendingEffect !== true, '工甲招式應已實作');
    assert.equals('damage', profile!.effectKind);
    assert.equals('int', profile!.scalingStat);

    const gongJia = unit('gj', Faction.Player, 'tiger-tally-gong-jia-fu');
    assert.equals(0.3, tallyDefensePenetrationOf(gongJia));

    const target = unit('t', Faction.Enemy);
    const seen: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      advanceTallyCombo(gongJia, target);
      seen.push(Math.round(tallyComboDamageMultiplierOf(gongJia, target) * 100) / 100);
    }
    assert.equals('1,1.2,1.4,1.4,1.4', seen.join(','));

    // 換目標歸零
    const other = unit('o', Faction.Enemy);
    advanceTallyCombo(gongJia, other);
    assert.equals(1, tallyComboDamageMultiplierOf(gongJia, other));
  });

  suite.test('奉孝符：陣亡時全場敵軍混亂 1 回合；友軍與已陣亡者不受影響', () => {
    const guoJia = unit('gj', Faction.Player, 'tiger-tally-feng-xiao-fu');
    const enemyA = unit('ea', Faction.Enemy);
    const enemyDead = unit('ed', Faction.Enemy);
    enemyDead.currentHp = 0;
    const ally = unit('al', Faction.Player);
    const result = tallyDeathConfusionOf(guoJia, [guoJia, enemyA, enemyDead, ally]);
    assert.isTrue(!!result);
    assert.equals(1, result!.turns);
    assert.equals('ea', result!.targets.map((u) => u.id).join(','));
    // 沒有奉孝符的陣亡部隊不觸發
    assert.isTrue(tallyDeathConfusionOf(unit('x', Faction.Player), [enemyA]) === null);
  });

  suite.test('狼顧符：每回合策反一支血量 ≤ 30% 的非主將敵軍，血量高或主將不策反', () => {
    const sima = unit('sy', Faction.Player, 'tiger-tally-lang-gu-fu');
    const weak = unit('weak', Faction.Enemy);
    weak.currentHp = 20;
    const healthy = unit('healthy', Faction.Enemy);
    const generalWeak = unit('gw', Faction.Enemy);
    generalWeak.currentHp = 5;
    const isGeneral = (u: TroopUnit) => u.id === 'gw';

    const defected = applyTallyDefection([sima, weak, healthy, generalWeak], Faction.Player, isGeneral, () => 0);
    assert.equals('weak', defected.map((u) => u.id).join(','));
    assert.equals(Faction.Player, weak.faction);
    assert.equals(Faction.Enemy, healthy.faction);
    assert.equals(Faction.Enemy, generalWeak.faction);

    // 沒有候選時不策反
    const none = applyTallyDefection([sima, healthy], Faction.Player, isGeneral, () => 0);
    assert.equals(0, none.length);
  });

  suite.test('梟姬符：與男性相鄰時攻擊次數 +1；不相鄰或無此符為 0；孫尚香模板 id 解析到梟姬符', () => {
    assert.equals('tiger-tally-xiao-ji-fu', resolveTallyTemplateId('sun-shang-xiang'));
    const xiaoXiang = unit('sx', Faction.Player, 'tiger-tally-xiao-ji-fu');
    assert.equals(1, extraAttackHitsOf(xiaoXiang, true));
    assert.equals(0, extraAttackHitsOf(xiaoXiang, false));
    const generalTemplate = unit('sx2', Faction.Player, 'sun-shang-xiang');
    assert.equals(1, extraAttackHitsOf(generalTemplate, true));
    assert.equals(0, extraAttackHitsOf(unit('plain', Faction.Player), true));
  });

  suite.test('規格表：6、10 已改為沿用招式（reusesProfile），7、8、9 仍為殼（效果在被動、無主動招式）', () => {
    const flag = (id: string) => TIGER_TALLY_SPEC_TACTICS.find((t) => t.battleSkillId === id)?.reusesProfile;
    assert.isTrue(flag('tally-zhi-ti') === true);
    assert.isTrue(flag('tally-gong-jia') === true);
    assert.isTrue(flag('tally-feng-xiao') === false);
    assert.isTrue(flag('tally-lang-gu') === false);
    assert.isTrue(flag('tally-xiao-ji') === false);
  });

  return suite;
}
