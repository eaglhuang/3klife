/**
 * QMountWire.test.ts — Q 載入層的騎乘（rideable）、鏡像（mirrorSkin）、獨立馬條目（kind=horse）、小兵條目（kind=soldier）。
 * 只用手寫的假 manifest 文字與假舊設定，不含任何圖、骨架或 atlas。
 */
import { assert, TestSuite } from './TestRunner';
import { parseManifest } from '../assets/scripts/battle/shared/QBundleManifest';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { DEFAULT_Q_WIRE_SETTINGS, qGeneralSpineConfig, qSoldierSpineConfig, type QWireSettings } from '../assets/scripts/battle/shared/QGeneralWiring';
import type { UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

const ON: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: true, qTroopEnabled: true, qHorseEnabled: true };
const OFF: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: false, qTroopEnabled: false, qHorseEnabled: false };

const NO_CLIPS = { idle: null, walk: null, run: null, attack: null, hit: null, death: null, mount: null, ride: null };
const FOOT = { idle: 'idle', walk: 'walk_in_place', run: 'run', attack: 'spear_thrust', hit: 'hit', death: 'death_fall', mount: null, ride: null };
/** 騎兵藍（真實 bundle r2 的 soldier_cavalry_blue 形狀）：騎乘一體包，有 gallop／rider_idle，沒有 death。 */
const CAV = { idle: 'idle', walk: 'walk', run: 'gallop', attack: 'attack_spear', hit: 'hit', death: null, mount: 'mount_idle', ride: 'rider_idle' };

const FAKE = JSON.stringify({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    // 步行武將，有 hand_mirror
    { id: 'pang_de', name: '龐德', status: 'PASS', dir: 'generals/pang_de/', skeleton: 'pang_de.json', atlas: 'pang_de.atlas',
      one_h_px: 298, anchors: { foot: [330, 1245], grip: [121.6, 725.5], mount_seat: null }, slots: {},
      skins: ['default', 'hand_mirror', 'view_back'], clips: FOOT, mounted: false },
    // 步行武將，沒有 hand_mirror
    { id: 'plain_guy', status: 'PASS', dir: 'generals/plain_guy/', skeleton: 'plain.json', one_h_px: 298,
      anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: FOOT, mounted: false },
    // mounted=true 但骨架內沒有馬（關羽、呂布的實際狀態）
    { id: 'guan_yu', status: 'PASS', dir: 'generals/guan_yu/', skeleton: 'guan_yu.json', one_h_px: 298,
      anchors: { foot: [330, 1245], grip: null, mount_seat: [505, 345] }, slots: {}, skins: ['default', 'hand_mirror'], clips: FOOT, mounted: true },
    // 小兵（id 以 soldier_ 開頭 → kind 推為 soldier），步行，無騎乘
    { id: 'soldier_bow_red', status: 'REVIEW', dir: 'generals/soldier_bow_red/', skeleton: 'soldier_bow_red.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: null }, slots: {}, skins: ['default', 'view_back'],
      clips: { idle: 'idle', walk: 'walk', run: null, attack: 'attack_bow', hit: 'hit', death: null, mount: null, ride: null }, mounted: false },
    // 小兵騎兵（騎乘一體包）
    { id: 'soldier_cavalry_blue', kind: 'soldier', status: 'REVIEW', dir: 'generals/soldier_cavalry_blue/', skeleton: 'soldier_cavalry_blue.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: [-9.331, -8.311] }, slots: {}, skins: ['default', 'hand_mirror'], clips: CAV, mounted: true },
    // 騎乘但缺 ride clip（只有 mount）：rideable 仍為 true，idle 退回 idle
    { id: 'soldier_cav_mount_only', status: 'REVIEW', dir: 'generals/soldier_cav_mount_only/', skeleton: 'mo.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: { ...CAV, ride: null }, mounted: true },
    // 獨立馬套件（kind=horse）：不能進武將或小兵接線
    { id: 'horse_bay', kind: 'horse', status: 'REVIEW', dir: 'mounts/horse_bay/', skeleton: 'horse_bay.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: null }, slots: {}, skins: ['default'],
      clips: { idle: 'idle', walk: 'walk', run: 'gallop', attack: null, hit: null, death: null, mount: 'mount_idle', ride: 'rider_idle' }, mounted: false },
    // 種類寫錯：退為 general 並記 issue
    { id: 'weird', kind: 'dragon', status: 'PASS', dir: 'generals/weird/', skeleton: 'w.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: FOOT, mounted: false },
  ],
});

/** 舊步行武將設定：帶舊的 hand_mirror 名與 castClip，用來確認 Q 路徑不會沿用不存在的 skin 或舊 cast。 */
const TEMPLATE_GEN = {
  path: 'spine/generals/pang_de/pang_de', displayScale: 0.22, labelToFoot: 230, footOffset: { x: 9, y: 0 },
  walkGroundSpeed: 93.33, speedMultiplier: 2, maxAnimationSpeed: 1.6, mirrorSkin: 'hand_mirror', bobPx: 5,
  castClip: { name: 'cast', loop: false, duration: 1 }, clips: {},
} as unknown as UnitSpineConfig;
const TEMPLATE_SOLDIER = {
  path: 'spine/soldiers/cav/cav', displayScale: 0.17, labelToFoot: 200, footOffset: { x: 0, y: 0 },
  walkGroundSpeed: 80, speedMultiplier: 1, maxAnimationSpeed: 1.4, bobPx: 3, clips: {},
} as unknown as UnitSpineConfig;

function makeRegistry(): QGeneralRegistry {
  const r = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle' }));
  eq(r.load(FAKE).ok, true);
  return r;
}

export function createQMountWireSuite(): TestSuite {
  const s = new TestSuite('QMountWire (騎乘／鏡像／馬／小兵 載入層)');

  // ── manifest 種類 ──
  s.test('manifest：kind 明確值優先；soldier_ 開頭推為 soldier；未知 kind 退為 general 並記 issue', () => {
    const p = parseManifest(FAKE);
    eq(p.ok, true);
    const byId = new Map((p.manifest?.generals ?? []).map(g => [g.id, g]));
    eq(byId.get('pang_de')?.kind, 'general');
    eq(byId.get('soldier_bow_red')?.kind, 'soldier');
    eq(byId.get('soldier_cavalry_blue')?.kind, 'soldier');
    eq(byId.get('horse_bay')?.kind, 'horse');
    eq(byId.get('weird')?.kind, 'general');
    eq(p.issues.some(i => i.generalId === 'weird' && i.field === 'kind'), true);
  });

  s.test('registry：horse_bay 的 kind=horse，且沒有 mounted 旗標就不是騎乘', () => {
    const e = makeRegistry().peek('horse_bay');
    eq(e?.kind, 'horse');
    eq(e?.rideable, false);
  });

  // ── 騎乘 ──
  s.test('騎乘一體包（soldier_cavalry_blue）：ridingTier=1 通過，idle→rider_idle 循環、move→gallop 循環、bobPx=0', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_cavalry_blue', TEMPLATE_SOLDIER, 1);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.entry.rideable, true);
    eq(r.config.clips.idle.name, 'rider_idle');
    eq(r.config.clips.idle.loop, true);
    eq(r.config.clips.move.name, 'gallop');
    eq(r.config.clips.move.loop, true);
    eq(r.config.clips.retreat.name, 'walk');
    eq(r.config.clips.attack.name, 'attack_spear');
    eq(r.config.clips.hit.name, 'hit');
    eq(r.config.clips.dodge.name, 'hit');
    // death 缺 → fall 退到 hit（淡出的接線留給 overlay，見結果檔）
    eq(r.config.clips.fall.name, 'hit');
    eq(r.config.bobPx, 0);
  });

  s.test('騎乘 clip 只有 mount、沒有 ride：idle 退回 idle（仍是騎乘配置，bobPx=0）', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_cav_mount_only', TEMPLATE_SOLDIER, 1);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.clips.idle.name, 'idle');
    eq(r.config.bobPx, 0);
  });

  s.test('騎乘包不可給步行單位（ridingTier=0）→ ride_tier_mismatch', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_cavalry_blue', TEMPLATE_SOLDIER, 0);
    eq(!r.ok && r.reason === 'ride_tier_mismatch', true);
  });

  s.test('mounted 但沒有馬 clip（關羽型）ridingTier=1 → mounted_not_wired，退回舊騎乘包', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'guan_yu', TEMPLATE_GEN, 1);
    eq(!r.ok && r.reason === 'mounted_not_wired', true);
  });

  s.test('步行武將 ridingTier=0 不受影響：bobPx 沿用 template，clip 為步行對照', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', TEMPLATE_GEN, 0);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.bobPx, 5);
    eq(r.config.clips.idle.name, 'idle');
    eq(r.config.clips.move.name, 'walk_in_place');
    eq(r.config.clips.move.loop, true);
  });

  // ── 鏡像 ──
  s.test('鏡像：有 hand_mirror 的條目 mirrorSkin=hand_mirror（Q 自己的 skin）', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', TEMPLATE_GEN, 0);
    eq(r.ok && r.config.mirrorSkin, 'hand_mirror');
  });

  s.test('鏡像：沒有 hand_mirror 的條目 mirrorSkin=undefined，不沿用舊 template 的 skin 名', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'plain_guy', TEMPLATE_GEN, 0);
    eq(r.ok, true);
    if (r.ok) eq(r.config.mirrorSkin, undefined);
  });

  s.test('舊 cast 不沿用：Q 配置的 castClip 為 undefined（沿用 attack）', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', TEMPLATE_GEN, 0);
    eq(r.ok && r.config.castClip, undefined);
  });

  // ── 小兵 ──
  s.test('小兵：displayScale 沿用 template（不用 1H 換算）；武將則用 one_h_px 換算', () => {
    const reg = makeRegistry();
    const soldier = qSoldierSpineConfig(reg, ON, 'soldier_bow_red', TEMPLATE_SOLDIER, 0);
    eq(soldier.ok && soldier.config.displayScale, 0.17);
    const gen = qGeneralSpineConfig(reg, ON, 'pang_de', TEMPLATE_GEN, 0);
    eq(gen.ok && gen.config.displayScale !== 0.22, true);
  });

  s.test('小兵 warnings 含 soldier_scale_use_template', () => {
    const r = qSoldierSpineConfig(makeRegistry(), ON, 'soldier_bow_red', TEMPLATE_SOLDIER, 0);
    eq(r.ok && r.warnings.includes('soldier_scale_use_template'), true);
  });

  s.test('小兵條目不進武將接線 → kind_mismatch；武將不進小兵接線 → kind_mismatch', () => {
    const reg = makeRegistry();
    const a = qGeneralSpineConfig(reg, ON, 'soldier_bow_red', TEMPLATE_SOLDIER, 0);
    const b = qSoldierSpineConfig(reg, ON, 'pang_de', TEMPLATE_GEN, 0);
    eq(!a.ok && a.reason === 'kind_mismatch', true);
    eq(!b.ok && b.reason === 'kind_mismatch', true);
  });

  // ── 獨立馬 ──
  s.test('獨立馬（horse_bay）不進武將或小兵接線 → kind_mismatch', () => {
    const reg = makeRegistry();
    const a = qGeneralSpineConfig(reg, ON, 'horse_bay', TEMPLATE_GEN, 0);
    const b = qSoldierSpineConfig(reg, ON, 'horse_bay', TEMPLATE_SOLDIER, 0);
    eq(!a.ok && a.reason === 'kind_mismatch', true);
    eq(!b.ok && b.reason === 'kind_mismatch', true);
  });

  // ── 旗標 ──
  s.test('旗標關閉：武將與小兵都 disabled（騎乘、鏡像都不生效）', () => {
    const reg = makeRegistry();
    const a = qGeneralSpineConfig(reg, OFF, 'pang_de', TEMPLATE_GEN, 0);
    const b = qSoldierSpineConfig(reg, OFF, 'soldier_cavalry_blue', TEMPLATE_SOLDIER, 1);
    eq(!a.ok && a.reason === 'disabled', true);
    eq(!b.ok && b.reason === 'troop_disabled', true);
  });

  s.test('騎乘配置同一條目連續取用回傳同一物件（不每幀重建）', () => {
    const reg = makeRegistry();
    const a = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', TEMPLATE_SOLDIER, 1);
    const b = qSoldierSpineConfig(reg, ON, 'soldier_cavalry_blue', TEMPLATE_SOLDIER, 1);
    eq(a.ok && b.ok && a.config === b.config, true);
  });

  return s;
}
