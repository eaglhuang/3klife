// PROG-2-11414：小兵與騎兵 Spine 動作覆蓋檢查（純資料，不載入引擎）。
// 每個兵種（我方藍、敵方紅）設定的每個動作，必須在骨架 JSON 的 animations 內找到，或有存在的 fallback。
// 缺動作時遊戲會靜默退回 fallback 或無動畫，這裡改成測試即時報錯。
import { strict as assert } from 'assert';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { ActionClip, UnitAction } from '../assets/scripts/battle/shared/UnitPresentationCore';
import { troopSpineConfig, UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';
import { ATTACK_CLIP_SUBSTITUTES, ATTACK_SPINE_CLIP, resolveAttackClip } from '../assets/scripts/battle/shared/AttackStyle';
import { resolveUnitClipName } from '../assets/scripts/battle/shared/SoldierClipFallback';
import { TestSuite } from './TestRunner';

// 從實際骨架 JSON 讀出的動作集合（槍兵／弓兵缺 attack_slash，盾兵以外的近戰骨架缺的是 attack_bow 以外都有；騎兵為騎乘版）。
const COMMON = ['idle', 'walk', 'attack_spear', 'attack_shield', 'attack_bow', 'dash_in', 'retreat', 'duel_attack', 'hit', 'dodge', 'fall'];
const SKELETON_ANIMS: Record<string, string[]> = {
  spear: COMMON, bow: COMMON, shield: [...COMMON, 'attack_slash'], infantry: [...COMMON, 'attack_slash'], engineer: [...COMMON, 'attack_slash'],
  medic: [...COMMON, 'attack_slash'], navy: [...COMMON, 'attack_slash'], elite_infantry: [...COMMON, 'attack_slash'], elite_shield: [...COMMON, 'attack_slash'],
  cavalry: ['idle', 'walk', 'trot', 'gallop', 'retreat', 'duel_attack', 'attack_spear', 'attack_shield', 'attack_bow', 'mount_hit', 'mount_dodge', 'mount_fall', 'hit', 'dodge', 'fall'],
};
const ATTACK_CLIPS_IN_USE = ['attack_spear', 'attack_shield', 'attack_slash', 'attack_bow'];

const RESOURCES_ROOT = join(__dirname, '..', 'assets', 'resources');
const ACTIONS: UnitAction[] = ['idle', 'move', 'retreat', 'attack', 'hit', 'dodge', 'fall'];

/** 讀出骨架 JSON 的動作名稱集合；檔案缺失時回傳 null。 */
function animationsOf(path: string): Set<string> | null {
  const file = join(RESOURCES_ROOT, `${path}.json`);
  if (!existsSync(file)) return null;
  const json = JSON.parse(readFileSync(file, 'utf8')) as { animations?: Record<string, unknown> };
  return new Set(Object.keys(json.animations ?? {}));
}

/** 動作解析：自身存在用自身，否則用 fallback，兩者都沒有就回傳 null。 */
function resolveClip(clip: ActionClip, available: Set<string>): string | null {
  if (available.has(clip.name)) return clip.name;
  if (clip.fallback && available.has(clip.fallback)) return clip.fallback;
  return null;
}

function checkConfig(label: string, config: UnitSpineConfig): string[] {
  const available = animationsOf(config.path);
  if (!available) return [`${label}: 骨架檔缺失 ${config.path}.json`];
  const problems: string[] = [];
  for (const action of ACTIONS) {
    const clip = config.clips[action];
    if (!resolveClip(clip, available)) {
      problems.push(`${label}: 動作 ${action} 找不到 ${clip.name}${clip.fallback ? `（fallback ${clip.fallback} 也不存在）` : ''}`);
    }
  }
  return problems;
}

const cases: Array<{ label: string; troop: string; isEnemy: boolean; tallyTemplateId?: string | null }> = [
  { label: 'pikeman', troop: 'pikeman', isEnemy: false },
  { label: 'archer', troop: 'archer', isEnemy: false },
  { label: 'shield', troop: 'shield', isEnemy: false },
  { label: 'infantry', troop: 'infantry', isEnemy: false },
  { label: 'engineer', troop: 'engineer', isEnemy: false },
  { label: 'medic', troop: 'medic', isEnemy: false },
  { label: 'navy', troop: 'navy', isEnemy: false },
  { label: 'elite_infantry', troop: 'infantry', isEnemy: false, tallyTemplateId: 'tiger-tally-xian-zhen' },
  { label: 'elite_shield', troop: 'shield', isEnemy: false, tallyTemplateId: 'tiger-tally-shield-line' },
  { label: 'cavalry', troop: 'cavalry', isEnemy: false },
];
// 敵方每個兵種都要有紅版素材（騎兵紅版為騎乘版）。
const enemyCases = cases.map((c) => ({ ...c, label: `enemy_${c.label}`, isEnemy: true, tallyTemplateId: null }));

export function createTroopSpineClipCoverageSuite(): TestSuite {
  const suite = new TestSuite('TroopSpineClipCoverage');
  suite.test('小兵與騎兵：每個動作都在骨架內找得到（或有 fallback）', () => {
    // 私有 Spine 素材不進版控（乾淨工作樹沒有），缺素材目錄時略過，主目錄有素材時才真正比對。
    if (!existsSync(join(RESOURCES_ROOT, 'spine', 'soldiers'))) {
      console.log('TroopSpineClipCoverage: 私有 Spine 小兵素材不在此工作樹，略過比對');
      return;
    }
    const problems: string[] = [];
    for (const c of [...cases, ...enemyCases]) {
      const config = troopSpineConfig(c.troop, c.isEnemy, c.tallyTemplateId ?? null);
      problems.push(...checkConfig(c.label, config));
    }

    assert.deepEqual(problems, [], `小兵動作覆蓋缺口:\n${problems.join('\n')}`);
  });
  suite.test('騎兵（PROG-2-11718）：受擊／閃避／倒地用騎乘版分動作 mount_*，缺時退回騎手動作', () => {
    for (const isEnemy of [false, true]) {
      const config = troopSpineConfig('cavalry', isEnemy, null);
      assert.equal(config.clips.hit.name, 'mount_hit');
      assert.equal(config.clips.dodge.name, 'mount_dodge');
      assert.equal(config.clips.fall.name, 'mount_fall');
      assert.equal(config.clips.hit.fallback, 'hit');
      assert.equal(config.clips.dodge.fallback, 'hit');
      assert.equal(config.clips.fall.fallback, 'hit');
      // 攻擊與移動不受影響（沿用原本的槍兵突刺與小跑／奔馳）
      assert.equal(config.clips.attack.name, 'attack_spear');
      assert.equal(config.clips.move.name, 'gallop');
    }
    // 騎乘版骨架缺檔（工作樹沒有私有素材）時略過實際動作名比對
    const blueFile = join(RESOURCES_ROOT, 'spine', 'soldiers', 'soldier_cavalry_blue', 'soldier_cavalry_blue__mount_horse_bay.json');
    if (existsSync(blueFile)) {
      const names = animationsOf('spine/soldiers/soldier_cavalry_blue/soldier_cavalry_blue__mount_horse_bay');
      assert.ok(names?.has('mount_hit') && names.has('mount_dodge') && names.has('mount_fall'), '騎乘版藍骨架缺 mount_hit／mount_dodge／mount_fall');
    }
  });
  suite.test('兵種乘以動作：每個兵種骨架 × 每個動作（含各攻擊分動作）都解析得到可播片段（PROG-2-11985）', () => {
    const cfgCases: Array<[string, string, string | null]> = [
      ['spear', 'pikeman', null], ['bow', 'archer', null], ['shield', 'shield', null], ['infantry', 'infantry', null], ['engineer', 'engineer', null],
      ['medic', 'medic', null], ['navy', 'navy', null], ['elite_infantry', 'infantry', 'tiger-tally-xian-zhen'], ['elite_shield', 'shield', 'tiger-tally-shield-line'], ['cavalry', 'cavalry', null],
    ];
    const problems: string[] = [];
    for (const [art, troop, tally] of cfgCases) {
      const has = (n: string): boolean => SKELETON_ANIMS[art].includes(n);
      const config = troopSpineConfig(troop, false, tally);
      for (const action of ACTIONS) {
        const name = resolveUnitClipName(config.path.startsWith('spine/') ? config.path : `spine/soldiers/${art}`, action, config.clips[action], has);
        if (!has(name)) problems.push(`${art} × ${action}：${config.clips[action].name} 找不到可播片段`);
      }
      for (const wanted of ATTACK_CLIPS_IN_USE) {
        const pick = resolveAttackClip(wanted, config.clips.attack, has);
        if (!has(pick.clip.name) && art !== 'cavalry') problems.push(`${art} × ${wanted}：解析到 ${pick.clip.name} 骨架也沒有`);
        if (pick.clip.name !== wanted && !pick.reason) problems.push(`${art} × ${wanted}：退回卻沒有寫原因`);
        assert.equal(pick.clip.duration, config.clips.attack.duration, '攻擊片段時長沿用通用攻擊');
      }
    }
    assert.deepEqual(problems, [], problems.join('\n'));
  });
  suite.test('攻擊分動作替代：槍兵／弓兵缺 attack_slash 改借盾擊並寫明原因；全缺才退通用攻擊', () => {
    const generic = { name: 'duel_attack', loop: false, duration: 1 };
    const pick = resolveAttackClip('attack_slash', generic, n => n === 'attack_shield' || n === 'duel_attack');
    assert.equal(pick.clip.name, 'attack_shield');
    assert.ok(pick.reason && pick.reason.includes('attack_slash'));
    const none = resolveAttackClip('attack_slash', generic, n => n === 'duel_attack');
    assert.equal(none.clip.name, 'duel_attack');
    assert.ok(none.reason && none.reason.includes('通用攻擊'));
    assert.equal(resolveAttackClip(null, generic, () => true).reason, null);
    for (const name of Object.values(ATTACK_SPINE_CLIP)) if (name && name !== 'attack_bow') assert.ok(name in ATTACK_CLIP_SUBSTITUTES, `${name} 沒有替代表`);
  });
  return suite;
}
