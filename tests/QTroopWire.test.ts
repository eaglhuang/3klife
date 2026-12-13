/**
 * QTroopWire.test.ts — 小兵隊伍（troop 路徑）接 Q 條目：兵種→條目 id、騎兵 ridingTier、旗標關閉不變、
 * 死亡缺 death 退 hit、鏡像、以 template 為鍵的快取（騎兵染色不會互相污染）。
 * 只用手寫的假 manifest 文字與假舊設定，不含任何圖、骨架或 atlas。
 */
import { assert, TestSuite } from './TestRunner';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { DEFAULT_Q_WIRE_SETTINGS, qSoldierSpineConfig, qGeneralSpineConfig, type QWireSettings } from '../assets/scripts/battle/shared/QGeneralWiring';
import { troopQSoldierId, troopSpineConfig, type UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

const ON: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: true, qTroopEnabled: true, qHorseEnabled: true };
const OFF: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: false, qTroopEnabled: false, qHorseEnabled: false };

const WALK = { idle: 'idle', walk: 'walk', run: null, attack: 'attack_spear', hit: 'hit', death: null, mount: null, ride: null };
const WITH_DEATH = { ...WALK, death: 'death_fall' };
/** 騎兵藍：騎乘一體包（與 QMountWire 的 CAV 同形狀）。 */
const CAV = { idle: 'idle', walk: 'walk', run: 'gallop', attack: 'attack_spear', hit: 'hit', death: null, mount: 'mount_idle', ride: 'rider_idle' };

function entry(id: string, status: string, clips: unknown, mounted: boolean, skins: string[]): Record<string, unknown> {
  return {
    id, status, dir: `generals/${id}/`, skeleton: `${id}.json`, one_h_px: 298,
    anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, skins, clips, mounted,
  };
}

const FAKE = JSON.stringify({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    entry('soldier_spear_blue', 'REVIEW', WALK, false, ['default', 'hand_mirror']),
    entry('soldier_spear_red', 'REVIEW', WITH_DEATH, false, ['default', 'hand_mirror']),
    entry('soldier_bow_red', 'REVIEW', { ...WALK, attack: 'attack_bow' }, false, ['default', 'view_back']),
    entry('soldier_cavalry_blue', 'REVIEW', CAV, true, ['default', 'hand_mirror']),
    entry('pang_de', 'PASS', WALK, false, ['default', 'hand_mirror']),
  ],
});

/** 舊步兵設定（troopSpineConfig 的形狀）；只提供 path 與調諧值給 Q 路徑沿用。 */
const LEGACY_SOLDIER = {
  path: 'spine/soldiers/soldier_spear_blue/soldier_spear_blue', displayScale: 0.18, labelToFoot: 110, footOffset: { x: 4, y: 0 },
  walkGroundSpeed: 100, speedMultiplier: 2, maxAnimationSpeed: 1.4, bobPx: 3, mirrorSkin: 'hand_mirror', clips: {},
} as unknown as UnitSpineConfig;

function makeRegistry(): QGeneralRegistry {
  const r = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle' }));
  eq(r.load(FAKE).ok, true);
  return r;
}

export function createQTroopWireSuite(): TestSuite {
  const s = new TestSuite('QTroopWire (小兵隊伍接 Q 條目)');

  s.test('troopQSoldierId：步兵依素材名＋陣營；騎兵藍／紅；精銳外觀只在底兵種相符時套用', () => {
    eq(troopQSoldierId('pikeman', false), 'soldier_spear_blue');
    eq(troopQSoldierId('pikeman', true), 'soldier_spear_red');
    eq(troopQSoldierId('archer', true), 'soldier_bow_red');
    eq(troopQSoldierId('cavalry', false), 'soldier_cavalry_blue');
    eq(troopQSoldierId('cavalry', true), 'soldier_cavalry_red');
    eq(troopQSoldierId('infantry', false, 'tiger-tally-xian-zhen'), 'soldier_elite_infantry_blue');
    // 底兵種不符（槍兵拿步兵的精銳模板）不套精銳外觀
    eq(troopQSoldierId('pikeman', false, 'tiger-tally-xian-zhen'), 'soldier_spear_blue');
    // 未知兵種退槍兵，與 troopSpineConfig 一致
    eq(troopQSoldierId('zzz', false), 'soldier_spear_blue');
  });

  s.test('troopQSoldierId 與舊 troopSpineConfig 選到同一副素材（路徑一致）', () => {
    const cases: Array<[string, boolean, string | null]> = [
      ['pikeman', false, null], ['pikeman', true, null], ['archer', false, null], ['archer', true, null],
      ['shield', false, null], ['infantry', true, 'tiger-tally-xian-zhen'], ['engineer', false, null], ['navy', true, null],
    ];
    for (const [troop, enemy, tally] of cases) {
      const id = troopQSoldierId(troop, enemy, tally);
      const legacy = troopSpineConfig(troop, enemy, tally);
      eq(legacy.path, `spine/soldiers/${id}/${id}`);
    }
  });

  s.test('旗標關閉：小兵一律 disabled，呼叫端退回舊骨架', () => {
    const r = qSoldierSpineConfig(makeRegistry(), OFF, 'soldier_spear_blue', LEGACY_SOLDIER, 0);
    eq(r.ok, false);
    eq(!r.ok && r.reason, 'troop_disabled');
  });

  s.test('步兵（ridingTier=0）：通過，路徑為 Q 骨架，鏡像用 hand_mirror，walk 配 walk', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_spear_blue', LEGACY_SOLDIER, 0);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.path, 'q-bundle/generals/soldier_spear_blue/soldier_spear_blue');
    eq(r.config.mirrorSkin, 'hand_mirror');
    eq(r.config.clips.move.name, 'walk');
    eq(r.config.bobPx, 3);
  });

  s.test('死亡缺 death：fall 退到 hit（淡出由既有 playDeath 的 fadeOutAndRemove 負責）', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_spear_blue', LEGACY_SOLDIER, 0);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.clips.fall.name, 'hit');
    eq(r.config.clips.fall.loop, false);
  });

  s.test('有 death 的小兵：fall 用 death_fall', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_spear_red', LEGACY_SOLDIER, 0);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.clips.fall.name, 'death_fall');
  });

  s.test('騎兵藍 ridingTier=1：通過（騎乘一體包，bobPx=0）；ridingTier=0 → ride_tier_mismatch 退回舊包', () => {
    const reg = makeRegistry();
    const cav = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', LEGACY_SOLDIER, 1);
    eq(cav.ok, true);
    if (cav.ok) { eq(cav.config.bobPx, 0); eq(cav.config.clips.idle.name, 'rider_idle'); }
    const walk = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', LEGACY_SOLDIER, 0);
    eq(walk.ok, false);
    eq(!walk.ok && walk.reason, 'ride_tier_mismatch');
  });

  s.test('步兵給 ridingTier=1 → mounted_not_wired（不會把步兵當騎兵）', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_spear_blue', LEGACY_SOLDIER, 1);
    eq(r.ok, false);
    eq(!r.ok && r.reason, 'mounted_not_wired');
  });

  s.test('條目不存在（例如紅方騎兵未匯入）→ general_not_found，退回舊骨架', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_cavalry_red', LEGACY_SOLDIER, 1);
    eq(r.ok, false);
    eq(!r.ok && r.reason, 'general_not_found');
  });

  s.test('快取以 template 為鍵：同條目、不同 tint 的舊設定各自得到自己的 tint；同一 template 回同一物件', () => {
    const reg = makeRegistry();
    const red = { ...LEGACY_SOLDIER, tint: { r: 255, g: 96, b: 96 } } as unknown as UnitSpineConfig;
    const plain = { ...LEGACY_SOLDIER } as UnitSpineConfig;
    const a = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', red, 1);
    const b = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', plain, 1);
    eq(a.ok && a.config.tint?.r, 255);
    eq(b.ok && b.config.tint, undefined);
    const a2 = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', red, 1);
    eq(a.ok && a2.ok && a.config === a2.config, true);
  });

  s.test('武將快取維持舊行為：不同 template 物件仍回同一份設定（武將 generalSpineConfig 每次回新物件）', () => {
    const reg = makeRegistry();
    const t1 = { ...LEGACY_SOLDIER } as UnitSpineConfig;
    const t2 = { ...LEGACY_SOLDIER } as UnitSpineConfig;
    const a = qGeneralSpineConfig(reg, ON, 'pang_de', t1, 0);
    const b = qGeneralSpineConfig(reg, ON, 'pang_de', t2, 0);
    eq(a.ok && b.ok && a.config === b.config, true);
  });

  s.test('hasFailed 命中時小兵退回舊骨架（path_failed）', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_spear_blue', LEGACY_SOLDIER, 0, path => path.includes('soldier_spear_blue'));
    eq(r.ok, false);
    eq(!r.ok && r.reason, 'path_failed');
  });

  return s;
}
