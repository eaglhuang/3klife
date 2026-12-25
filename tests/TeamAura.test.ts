/**
 * TeamAura.test.ts — 奧義全隊增益 aura（SYS-SKILL-ULT-0002）
 */
import * as fs from 'fs';
import * as path from 'path';
import { StatusEffect } from '../assets/scripts/shared/CommonEnums';
import { TestSuite, assert } from './TestRunner';
import {
    TEAM_AURA_CAPS,
    TEAM_AURA_PARAMS,
    applyTeamAuraToDamage,
    startTeamAura,
    teamAuraAccuracyDelta,
    teamAuraAttackMultiplier,
    teamAuraCounterRate,
    teamAuraDefenseMultiplier,
    teamAuraNoticeText,
    teamAuraResistsDebuff,
    teamAuraShieldFor,
    teamAuraTargets,
    teamAuraVsDebuffedMultiplier,
    tickTeamAura,
} from '../assets/scripts/battle/shared/TeamAura';

export function createTeamAuraSuite(): TestSuite {
    const suite = new TestSuite('TeamAura (奧義全隊增益 SYS-SKILL-ULT-0002)');

    suite.test('全隊目標只取同陣營存活單位，死亡與敵方排除', () => {
        const u = (id: string, faction: string, dead = false) => ({ id, faction, isDead: () => dead });
        const picked = teamAuraTargets([u('a', 'player'), u('b', 'player', true), u('c', 'enemy')], 'player');
        assert.equals('a', picked.map((x) => x.id).join(','));
    });

    suite.test('曹操魏武揮鞭：攻擊 ×1.65 持續 4 回合，到期回報 ended 並回 1', () => {
        let a = startTeamAura(null, 'ult-cao-cao-1');
        assert.equals(1.65, teamAuraAttackMultiplier(a));
        let t = tickTeamAura(a);
        t = tickTeamAura(t.aura);
        t = tickTeamAura(t.aura);
        assert.equals('active', t.phase);
        t = tickTeamAura(t.aura);
        assert.equals('ended', t.phase);
        assert.equals(1, teamAuraAttackMultiplier(t.aura));
    });

    suite.test('同家族不疊加：逐欄取高、回合取長、來源改為最後施放者，且不超過上限', () => {
        const a = startTeamAura(startTeamAura(null, 'ult-cao-cao-1'), 'ult-zhao-yun-4');
        assert.equals('ult-zhao-yun-4', a?.ultimateId);
        assert.equals(1.65, teamAuraAttackMultiplier(a));
        assert.equals(1.4, teamAuraDefenseMultiplier(a));
        const twice = startTeamAura(startTeamAura(null, 'ult-guan-yu-4'), 'ult-guan-yu-4');
        assert.isTrue(teamAuraAttackMultiplier(twice) <= TEAM_AURA_CAPS.attackMultiplier);
        assert.equals(startTeamAura(null, 'ult-diao-chan-1'), null);
    });

    suite.test('結算順序：先減傷再護盾吸收，剩餘扣 HP', () => {
        const sima = startTeamAura(null, 'ult-sima-yi-5');
        assert.equals(50, applyTeamAuraToDamage(sima, 100, 0).hpDamage);
        const r = applyTeamAuraToDamage(sima, 100, 30);
        assert.equals(20, r.hpDamage);
        assert.equals(0, r.shieldLeft);
        const shielded = { ...startTeamAura(null, 'ult-cao-cao-1')!, shieldPct: 0.15 };
        assert.equals(150, teamAuraShieldFor(shielded, 1000));
        assert.equals(0, teamAuraShieldFor(startTeamAura(null, 'ult-cao-cao-1'), 1000));
    });

    suite.test('參數表每一筆都對得到 team-buff 家族的奧義', () => {
        const raw = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../assets/resources/data/master/ultimate-definitions.json'), 'utf8'));
        const list: Array<{ id: string; family?: string }> = raw.data ?? raw;
        for (const id of Object.keys(TEAM_AURA_PARAMS)) {
            assert.equals('team-buff', list.find((u) => u.id === id)?.family, id);
        }
    });

    suite.test('戰報提示：開始寫全隊效果與回合，結束寫回退', () => {
        assert.equals('我軍全隊增益：攻擊 +65%（4 回合）',
            teamAuraNoticeText({ faction: 'player', phase: 'started', ultimateId: 'ult-cao-cao-1', turns: 4 }, true));
        assert.equals('敵軍全隊增益：攻擊 +100%、免控（4 回合）',
            teamAuraNoticeText({ faction: 'enemy', phase: 'started', ultimateId: 'ult-guan-yu-4', turns: 4 }, false));
        assert.equals('我軍全隊增益結束',
            teamAuraNoticeText({ faction: 'player', phase: 'ended', ultimateId: 'ult-cao-cao-1', turns: 0 }, true));
    });

    suite.test('郭嘉十勝定論：只對有負面狀態的目標增傷 30%，到期失效', () => {
        const a = startTeamAura(null, 'ult-guo-jia-2');
        assert.equals(1.3, teamAuraVsDebuffedMultiplier(a, true));
        assert.equals(1, teamAuraVsDebuffedMultiplier(a, false));
        assert.equals(1, teamAuraAttackMultiplier(a));
        let t = tickTeamAura(a); t = tickTeamAura(t.aura); t = tickTeamAura(t.aura);
        assert.equals(1, teamAuraVsDebuffedMultiplier(t.aura, true));
    });

    suite.test('孫權坐斷東南：只有弓兵與水軍命中 +25%，與其他增益合併不丟失', () => {
        const a = startTeamAura(null, 'ult-sun-quan-2');
        assert.equals(0.25, teamAuraAccuracyDelta(a, 'archer'));
        assert.equals(0.25, teamAuraAccuracyDelta(a, 'navy'));
        assert.equals(0, teamAuraAccuracyDelta(a, 'cavalry'));
        const merged = startTeamAura(a, 'ult-cao-cao-1');
        assert.equals(0.25, teamAuraAccuracyDelta(merged, 'archer'));
        assert.equals(1.65, teamAuraAttackMultiplier(merged));
    });

    suite.test('曹植建安風骨抗性：負面狀態依 30% 機率抵抗，正面狀態不受影響', () => {
        const a = startTeamAura(null, 'ult-cao-zhi-3');
        assert.isTrue(teamAuraResistsDebuff(a, StatusEffect.Stun, 0.1));
        assert.isFalse(teamAuraResistsDebuff(a, StatusEffect.Stun, 0.5));
        assert.isFalse(teamAuraResistsDebuff(a, StatusEffect.Fortified, 0.1));
        assert.isFalse(teamAuraResistsDebuff(null, StatusEffect.Stun, 0));
    });

    suite.test('孫權碧眼統軍反擊率：加在既有發動率上、不超過 100%、到期失效', () => {
        const a = startTeamAura(null, 'ult-sun-quan-4');
        assert.equals(0.8, Math.round(teamAuraCounterRate(a, 0.5) * 100) / 100);
        assert.equals(1, teamAuraCounterRate(a, 0.9));
        assert.equals(0.5, teamAuraCounterRate(null, 0.5));
        let t = tickTeamAura(a); t = tickTeamAura(t.aura);
        assert.equals(0.5, teamAuraCounterRate(t.aura, 0.5));
    });

    return suite;
}
