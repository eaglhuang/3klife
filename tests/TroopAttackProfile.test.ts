// PROG-2-11072：兵種攻擊檔案（資料驅動）、大戟士揮刺交替、連弩連發、騎兵系外觀。
import { strict as assert } from 'assert';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { TroopType } from '../assets/scripts/shared/CommonEnums';
import { ATTACK_SPINE_CLIP, attackStyleFor, pickAttackClipByName } from '../assets/scripts/battle/shared/AttackStyle';
import { ATTACK_IMPACT_SEC } from '../assets/scripts/battle/shared/AttackShotStyle';
import { attackSfxFor } from '../assets/scripts/battle/shared/AttackSfxMapping';
import { BATTLE_AUDIO_CUE, BATTLE_AUDIO_CLIP_MAP } from '../assets/scripts/battle/shared/BattleAudio';
import { DEFAULT_BATTLE_AUDIO_LAYERS, parseBattleAudioLayersConfig, pickUnitAttackSfx } from '../assets/scripts/battle/shared/BattleAudioLayers';
import { moveDustFor, rollDustParticle } from '../assets/scripts/battle/shared/MoveFeedback';
import { troopSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';
import { UnitPresentationCore } from '../assets/scripts/battle/shared/UnitPresentationCore';
import {
  AttackPlanner, DEFAULT_TROOP_ATTACK_CONFIG, HALBERD_INITIAL_STATE, HalberdState, attackVariantFor, cavalryDustSpec, cavalryLookFor,
  defaultAttackPlan, nextHalberdMove, parseTroopAttackConfig, resolveAttackPlan, setTroopAttackConfig, troopTypeForStyle,
} from '../assets/scripts/battle/shared/TroopAttackProfile';
import { TestSuite } from './TestRunner';

const read = (rel: string): unknown => JSON.parse(readFileSync(join(__dirname, '..', rel), 'utf-8'));

export function createTroopAttackProfileSuite(): TestSuite {
  const suite = new TestSuite('TroopAttackProfile');

  suite.test('資料檔與程式內預設一致、可被解析', () => {
    const raw = read('assets/resources/data/troop-attack-profiles.json');
    assert.deepEqual(parseTroopAttackConfig(raw), DEFAULT_TROOP_ATTACK_CONFIG);
    assert.equal(parseTroopAttackConfig(null), DEFAULT_TROOP_ATTACK_CONFIG, '讀不懂回預設');
    // 壞資料逐欄夾住：倍率、時間、非法風格
    const bad = parseTroopAttackConfig({ profiles: { a: { style: 'slash', timeScale: 99, impactSec: -4, sfxVolume: 'x' }, b: { style: 'nope' } } });
    assert.equal(bad.profiles.a.timeScale, 2);
    assert.equal(bad.profiles.a.impactSec, 0);
    assert.equal(bad.profiles.a.sfxVolume, 1);
    assert.equal(bad.profiles.b, undefined);
  });

  suite.test('步／工／醫／水／陷陣共用 slash 時各有不同的動作、前搖（命中秒）與出手音', () => {
    const plans = {
      infantry: resolveAttackPlan(TroopType.Infantry),
      engineer: resolveAttackPlan(TroopType.Engineer),
      medic: resolveAttackPlan(TroopType.Medic),
      navy: resolveAttackPlan(TroopType.Navy),
      elite: resolveAttackPlan(TroopType.Infantry, 'tiger-tally-xian-zhen'),
    };
    // 步兵沿用舊行為不變
    assert.deepEqual(plans.infantry, defaultAttackPlan(TroopType.Infantry));
    assert.equal(plans.infantry.clip, 'attack_slash');
    assert.equal(plans.infantry.impactSec, ATTACK_IMPACT_SEC.slash);
    // 五者的「動作＋命中秒＋音鍵」組合兩兩不同
    const sig = Object.values(plans).map(p => `${p.clip}|${p.timeScale}|${p.impactSec}|${p.sfxCue}`);
    assert.equal(new Set(sig).size, 5, sig.join('\n'));
    // 工兵錘子掛在 weapon 骨：只有揮砍會往前下砸（借盾擊時錘子只後仰），靠放慢、晚命中、錘擊聲與步兵區分
    assert.equal(plans.engineer.clip, 'attack_slash');
    assert.ok(plans.engineer.timeScale < 1 && plans.engineer.impactSec > plans.infantry.impactSec);
    assert.ok(1 / plans.engineer.timeScale <= troopSpineConfig(TroopType.Engineer).clips.attack.duration, '放慢後收招不可被截斷');
    assert.equal(plans.medic.clip, 'attack_spear');
    assert.ok(plans.medic.impactSec < plans.engineer.impactSec, '醫護點刺前搖短、工兵重砸前搖長');
    assert.ok(plans.elite.impactSec < plans.infantry.impactSec, '陷陣營出手更俐落');
    // 底兵種不符時不套用模板（盾兵不會因為步兵模板變陷陣）
    assert.equal(attackVariantFor(TroopType.Shield, 'tiger-tally-xian-zhen'), null);
    assert.equal(attackVariantFor('general', null), null);
  });

  suite.test('每個變體：風格合法、動作長度不超過交鋒動作、音鍵有出手音檔、命中秒在動畫內', () => {
    const clipLen: Record<string, number> = { attack_slash: 1, attack_spear: 1, attack_shield: 0.9, attack_bow: 1.2 };
    const cues = new Set<string>(Object.values(BATTLE_AUDIO_CUE));
    const audioFiles = new Set(readdirSync(join(__dirname, '../assets/bundles/audio/clips')).map(f => f.replace(/\.[^.]+$/, '')));
    const layers = parseBattleAudioLayersConfig(read('assets/resources/data/battle-audio-layers.json'));
    for (const [id, p] of Object.entries(DEFAULT_TROOP_ATTACK_CONFIG.profiles)) {
      assert.ok(p.clip && clipLen[p.clip] !== undefined, `${id} 動作名`);
      const real = clipLen[p.clip!] / p.timeScale;
      const generic = p.style === 'bow' ? 1.2 : p.style === 'shield' ? 0.9 : 1; // SOLDIER_ART 對應兵種的交鋒動作長度
      assert.ok(real <= Math.max(generic, 1.2) + 1e-9, `${id} 動畫 ${real}s 超過交鋒動作`);
      if (p.style !== 'bow') assert.ok(p.impactSec < real, `${id} 命中秒要在動畫內`);
      assert.ok(p.sfxCue && cues.has(p.sfxCue), `${id} 音鍵 ${p.sfxCue} 不在 BATTLE_AUDIO_CUE`);
      // 資料檔與內建預設都要有這個音鍵的出手音池，且檔案真的存在
      for (const cfg of [layers, DEFAULT_BATTLE_AUDIO_LAYERS]) {
        const pool = cfg.attack.clips[p.sfxCue!];
        assert.ok(pool && pool.length > 0, `${id} 缺出手音池`);
        for (const c of pool) assert.ok(audioFiles.has(c), `${c} 音檔不存在`);
        assert.ok(pickUnitAttackSfx(p.sfxCue!, cfg, () => 0.5), `${p.sfxCue} 選不出檔`);
      }
      assert.ok(BATTLE_AUDIO_CLIP_MAP[p.sfxCue as keyof typeof BATTLE_AUDIO_CLIP_MAP], `${p.sfxCue} 缺後備 clip`);
    }
    // 沿用舊音鍵的兵種不變
    assert.equal(resolveAttackPlan(TroopType.Pikeman).sfxCue, attackSfxFor(TroopType.Pikeman));
    assert.equal(ATTACK_SPINE_CLIP[attackStyleFor(TroopType.Shield)], resolveAttackPlan(TroopType.Shield).clip);
  });

  suite.test('大戟士揮擊／刺擊交替：預設交替、依目標偏好、同招不超過連續上限', () => {
    const rules = DEFAULT_TROOP_ATTACK_CONFIG.halberd;
    // 沒目標偏好：第一下橫掃，之後交替
    let st: HalberdState = HALBERD_INITIAL_STATE;
    const moves: string[] = [];
    for (let i = 0; i < 6; i++) { const r = nextHalberdMove(st, TroopType.Infantry, rules); moves.push(r.move); st = r.state; }
    assert.deepEqual(moves, ['sweep', 'thrust', 'sweep', 'thrust', 'sweep', 'thrust']);
    // 偏好刺（騎兵）：連刺到上限就插一招橫掃，再回來
    st = HALBERD_INITIAL_STATE;
    const vsCav: string[] = [];
    for (let i = 0; i < 6; i++) { const r = nextHalberdMove(st, TroopType.Cavalry, rules); vsCav.push(r.move); st = r.state; }
    assert.deepEqual(vsCav, ['thrust', 'thrust', 'sweep', 'thrust', 'thrust', 'sweep']);
    // 偏好掃（弓兵）
    st = HALBERD_INITIAL_STATE;
    const vsArc: string[] = [];
    for (let i = 0; i < 3; i++) { const r = nextHalberdMove(st, TroopType.Archer, rules); vsArc.push(r.move); st = r.state; }
    assert.deepEqual(vsArc, ['sweep', 'sweep', 'thrust']);
    // 任何目標序列下都不會連續超過上限
    const seq = [TroopType.Cavalry, TroopType.Shield, TroopType.Archer, TroopType.Medic, TroopType.Infantry, null, undefined, 'x'];
    st = HALBERD_INITIAL_STATE;
    let run = 0, last = '';
    for (let i = 0; i < 200; i++) {
      const r = nextHalberdMove(st, seq[(i * 7) % seq.length], rules);
      st = r.state;
      run = r.move === last ? run + 1 : 1; last = r.move;
      assert.ok(run <= rules.maxStreak, `第 ${i} 下連續 ${run} 次 ${r.move}`);
    }
    // 純函式：不改傳入狀態
    const frozen = Object.freeze({ last: 'sweep' as const, streak: 1 });
    assert.equal(nextHalberdMove(frozen, null, rules).move, 'thrust');
    assert.equal(frozen.streak, 1);
  });

  suite.test('大戟士出手計畫：揮擊走 slash、刺擊走 spear；各攻擊者狀態獨立', () => {
    const tpl = 'tiger-tally-shield-line';
    const planner = new AttackPlanner();
    const a1 = planner.plan('a', TroopType.Shield, tpl, TroopType.Infantry);
    const a2 = planner.plan('a', TroopType.Shield, tpl, TroopType.Infantry);
    const b1 = planner.plan('b', TroopType.Shield, tpl, TroopType.Infantry);
    assert.equal(a1.halberdMove, 'sweep');
    assert.equal(a1.clip, 'attack_slash');
    assert.equal(a1.style, 'slash');
    assert.equal(a2.halberdMove, 'thrust');
    assert.equal(a2.clip, 'attack_spear');
    assert.equal(a2.style, 'thrust');
    assert.equal(b1.halberdMove, 'sweep', '另一個攻擊者從頭開始');
    assert.notEqual(a1.sfxCue, a2.sfxCue, '揮與刺出手音不同');
    // 一般盾兵（沒有大戟士模板）不受影響，仍是盾擊
    const plain = planner.plan('c', TroopType.Shield, null, TroopType.Infantry);
    assert.deepEqual(plain, defaultAttackPlan(TroopType.Shield));
    assert.equal(plain.clip, 'attack_shield');
    planner.forget('a');
    assert.equal(planner.plan('a', TroopType.Shield, tpl, TroopType.Infantry).halberdMove, 'sweep');
  });

  suite.test('連弩手：加速連發、三連發節奏與音效；一般弓兵不變', () => {
    const cross = resolveAttackPlan(TroopType.Archer, 'tiger-tally-archer-volley');
    const bow = resolveAttackPlan(TroopType.Archer);
    assert.equal(cross.style, 'bow');
    assert.equal(cross.clip, 'attack_bow');
    assert.ok(cross.timeScale > 1, '連弩動作比弓兵快');
    assert.deepEqual([...cross.volleys], [0.13, 0.26]);
    assert.ok(cross.volleys.every((t, i, arr) => t > 0 && (i === 0 || t > arr[i - 1])), '連發偏移遞增');
    assert.ok(Math.max(...cross.volleys) < cross.impactSec, '連發要在首發命中前射完，不拖慢回合');
    assert.notEqual(cross.sfxCue, bow.sfxCue);
    assert.deepEqual(bow, defaultAttackPlan(TroopType.Archer));
    assert.deepEqual([...bow.volleys], []);
    // 連弩的出手音池與弓兵不同（多一檔輪播）
    assert.ok(pickUnitAttackSfx(cross.sfxCue, DEFAULT_BATTLE_AUDIO_LAYERS, () => 0));
  });

  suite.test('騎兵系外觀：虎符模板決定染色與塵色、粗細；敵方與一般騎兵不受影響', () => {
    const shock = cavalryLookFor('tiger-tally-cavalry-shock');
    const white = cavalryLookFor('tiger-tally-bai-ma');
    assert.ok(shock && white);
    assert.equal(cavalryLookFor(null), null);
    assert.equal(cavalryLookFor('tiger-tally-shield-line'), null);
    // 染色：重騎我方有色調；白馬不染（相乘染色只能變暗）；敵方一律不染
    const plain = troopSpineConfig('cavalry', false);
    const shockCfg = troopSpineConfig('cavalry', false, 'tiger-tally-cavalry-shock');
    assert.equal(plain.tint, undefined);
    assert.deepEqual(shockCfg.tint, shock!.tint);
    assert.equal(shockCfg.path, plain.path, '共用同一副骨架，不另載素材');
    assert.equal(troopSpineConfig('cavalry', false, 'tiger-tally-bai-ma'), plain);
    assert.equal(troopSpineConfig('cavalry', true, 'tiger-tally-cavalry-shock').tint, undefined);
    assert.equal(troopSpineConfig('cavalry', false, 'tiger-tally-cavalry-shock'), shockCfg, '同模板同一份設定（快取）');
    // 揚塵：重騎塵大色深、白馬塵小色淡、一般騎兵不變
    const base = moveDustFor(TroopType.Cavalry, 'plain');
    const dShock = cavalryDustSpec(base, shock), dWhite = cavalryDustSpec(base, white);
    assert.ok(dShock.scale > base.scale && dWhite.scale < base.scale);
    assert.equal(cavalryDustSpec(base, null), base);
    assert.equal(base.colorLight, undefined, '不改傳入的規格');
    const mid = (s: typeof base): number => { const c = rollDustParticle(s, () => 0.5).color; return c.r + c.g + c.b; };
    assert.ok(mid(dWhite) > mid(base) && mid(base) > mid(dShock), '白馬塵比一般亮、重騎塵比一般暗');
    const none = moveDustFor(TroopType.Navy, 'plain');
    assert.equal(cavalryDustSpec(none, shock), none, '無塵不補');
  });

  suite.test('指定分動作與動畫倍率：存在才用、缺動作退回、播完倍率還原', () => {
    const generic = { name: 'duel_attack', loop: false, duration: 1 };
    assert.deepEqual(pickAttackClipByName('attack_shield', generic, n => n === 'attack_shield'), { name: 'attack_shield', loop: false, duration: 1 });
    assert.equal(pickAttackClipByName('attack_shield', generic, () => false), generic);
    assert.equal(pickAttackClipByName(null, generic, () => true), generic);
    const core = new UnitPresentationCore(troopSpineConfig('bow'), { x: 0, y: 0 });
    core.play('attack', { name: 'attack_bow', loop: false, duration: 1.2 }, 1.5);
    assert.equal(core.snapshot().animationSpeed, 1.5);
    core.step(1.3);
    assert.equal(core.snapshot().action, 'idle');
    assert.equal(core.snapshot().animationSpeed, 1, '播完待機不可繼續加速');
    core.play('attack', undefined, Number.NaN);
    assert.equal(core.snapshot().animationSpeed, 1, '壞倍率退回 1');
  });

  suite.test('troopTypeForStyle 與風格對照；setTroopAttackConfig 可換資料並還原', () => {
    for (const style of ['thrust', 'shield', 'slash', 'bow', 'charge'] as const) assert.equal(attackStyleFor(troopTypeForStyle(style)), style);
    assert.equal(attackStyleFor(troopTypeForStyle('generic')), 'generic');
    setTroopAttackConfig({ byTroop: { engineer: 'x' }, profiles: { x: { style: 'bow', clip: 'attack_bow', timeScale: 1, impactSec: 0.3, sfxCue: null, volleys: [] } } });
    assert.equal(resolveAttackPlan(TroopType.Engineer).style, 'bow');
    assert.equal(resolveAttackPlan(TroopType.Engineer).sfxCue, attackSfxFor(TroopType.Archer), 'sfxCue 為 null 退回該風格代表兵種的音');
    assert.equal(resolveAttackPlan(TroopType.Medic).clip, 'attack_slash', '資料沒列的兵種走舊行為');
    setTroopAttackConfig(null);
    assert.equal(resolveAttackPlan(TroopType.Engineer).clip, 'attack_slash');
    assert.ok(existsSync(join(__dirname, '../assets/resources/data/troop-attack-profiles.json')));
  });

  return suite;
}
