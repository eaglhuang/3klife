/**
 * QHorseWire.test.ts — 獨立馬條目（kind=horse）組裝計畫：騎手＋馬、馬 skin 選擇、騎手 attach 到 saddle、clip 角色對照。
 * 只用手寫的假 manifest 文字與假舊設定，不含任何圖、骨架或 atlas。
 */
import { assert, TestSuite } from './TestRunner';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { DEFAULT_Q_WIRE_SETTINGS, type QWireSettings } from '../assets/scripts/battle/shared/QGeneralWiring';
import {
  HORSE_ROLE_OF_ACTION, SADDLE_BONE, horseRoleClips, planHorseRider, selectHorseSkin,
} from '../assets/scripts/battle/shared/QHorseWire';
import type { UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

const ON: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: true, qTroopEnabled: true, qHorseEnabled: true };
const OFF: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: false, qTroopEnabled: false, qHorseEnabled: false };

const FOOT = { idle: 'idle', walk: 'walk_in_place', run: 'run', attack: 'spear_thrust', hit: 'hit', death: 'death_fall', mount: null, ride: null };
const HORSE_CLIPS = { idle: 'idle', walk: 'walk', run: 'gallop', attack: null, hit: 'hit', death: null, mount: 'mount_idle', ride: null };

const FAKE = JSON.stringify({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    // 騎手：mounted=true、有 horse 欄位、沒有騎乘一體包 clip
    { id: 'guan_yu', status: 'PASS', dir: 'generals/guan_yu/', skeleton: 'guan_yu.json', one_h_px: 298, horse: 'horse_bay',
      anchors: { foot: [330, 1245], grip: [200, 700], mount_seat: [505, 345] }, slots: {}, skins: ['default', 'hand_mirror'], clips: FOOT, mounted: true },
    // 騎手：mounted=true 但沒有 horse 欄位
    { id: 'lu_bu', status: 'PASS', dir: 'generals/lu_bu/', skeleton: 'lu_bu.json', one_h_px: 298,
      anchors: { foot: [330, 1245], grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: FOOT, mounted: true },
    // 騎手但是騎乘一體包（有 mount clip）→ 不走獨立馬
    { id: 'pack_rider', status: 'PASS', dir: 'generals/pack_rider/', skeleton: 'pack.json', one_h_px: 298, horse: 'horse_bay',
      anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, skins: ['default'],
      clips: { ...FOOT, mount: 'mount_idle', ride: 'rider_idle' }, mounted: true },
    // 獨立馬：bay／sheet 兩個 skin，有 mount_seat
    { id: 'horse_bay', kind: 'horse', status: 'REVIEW', dir: 'mounts/horse_bay/', skeleton: 'horse_bay.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: [120, 40] }, slots: {}, skins: ['default', 'bay', 'sheet'], clips: HORSE_CLIPS, mounted: false },
    // 獨立馬沒有 mount_seat
    { id: 'horse_noseat', kind: 'horse', status: 'REVIEW', dir: 'mounts/horse_noseat/', skeleton: 'horse_noseat.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: null }, slots: {}, skins: ['default', 'war'], clips: HORSE_CLIPS, mounted: false },
    // 獨立馬只有 default skin
    { id: 'horse_plain', kind: 'horse', status: 'REVIEW', dir: 'mounts/horse_plain/', skeleton: 'horse_plain.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: [1, 2] }, slots: {}, skins: ['default'], clips: HORSE_CLIPS, mounted: false },
    // 騎乘一體包（給騎手 pack_rider 用的 horse 欄位測試以外，這裡只當作 horse 欄位指向非 horse 的條目）
    { id: 'soldier_cavalry_blue', status: 'REVIEW', dir: 'generals/soldier_cavalry_blue/', skeleton: 'cav.json', one_h_px: 298,
      anchors: { foot: null, grip: null, mount_seat: [-9, -8] }, slots: {}, skins: ['default'],
      clips: { idle: 'idle', walk: 'walk', run: 'gallop', attack: 'attack_spear', hit: 'hit', death: null, mount: 'mount_idle', ride: 'rider_idle' }, mounted: true },
    // 騎手 horse 欄位指向一個不存在的馬
    { id: 'zhao_yun', status: 'PASS', dir: 'generals/zhao_yun/', skeleton: 'zy.json', one_h_px: 298, horse: 'horse_ghost',
      anchors: { foot: [330, 1245], grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: FOOT, mounted: true },
    // 騎手 horse 欄位指向一個 kind=general 的條目
    { id: 'ma_chao', status: 'PASS', dir: 'generals/ma_chao/', skeleton: 'mc.json', one_h_px: 298, horse: 'guan_yu',
      anchors: { foot: [330, 1245], grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: FOOT, mounted: true },
  ],
});

const TEMPLATE_GEN = {
  path: 'spine/generals/guan_yu/guan_yu', displayScale: 0.22, labelToFoot: 230, footOffset: { x: 9, y: 0 },
  walkGroundSpeed: 93.33, speedMultiplier: 2, maxAnimationSpeed: 1.6, mirrorSkin: 'hand_mirror', bobPx: 5,
  castClip: { name: 'cast', loop: false, duration: 1 }, clips: {},
} as unknown as UnitSpineConfig;

function makeRegistry(): QGeneralRegistry {
  const r = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle' }));
  eq(r.load(FAKE).ok, true);
  return r;
}

export function createQHorseWireSuite(): TestSuite {
  const s = new TestSuite('QHorseWire (獨立馬條目組裝)');

  // ── manifest／登錄 ──
  s.test('manifest：horse 欄位讀成 horseId；沒寫為 null', () => {
    const reg = makeRegistry();
    eq(reg.peek('guan_yu')?.horseId, 'horse_bay');
    eq(reg.peek('lu_bu')?.horseId, null);
  });

  // ── skin 選擇 ──
  s.test('skin：請求的 sheet／war 在馬的 skins 內 → 直接用', () => {
    eq(selectHorseSkin('sheet', ['default', 'bay', 'sheet']).skin, 'sheet');
    eq(selectHorseSkin('war', ['default', 'war']).skin, 'war');
  });

  s.test('skin：未指定 → bay；bay 不在就依 bay→sheet→war 取第一個', () => {
    eq(selectHorseSkin(null, ['default', 'bay', 'sheet']).skin, 'bay');
    eq(selectHorseSkin(undefined, ['default', 'war']).skin, 'war');
    eq(selectHorseSkin(null, ['default', 'sheet', 'war']).skin, 'sheet');
  });

  s.test('skin：請求的不存在 → 改用可用的並記原因；未知名字記 unknown_horse_skin', () => {
    const a = selectHorseSkin('war', ['default', 'bay']);
    eq(a.skin, 'bay');
    eq(a.reason, 'requested_skin_missing');
    const b = selectHorseSkin('dragon', ['default', 'bay']);
    eq(b.skin, 'bay');
    eq(b.reason, 'unknown_horse_skin');
  });

  s.test('skin：馬只有 default → default；完全沒有 skin → null', () => {
    eq(selectHorseSkin('bay', ['default']).skin, 'default');
    eq(selectHorseSkin('bay', ['default']).reason, 'horse_skin_fallback_default');
    eq(selectHorseSkin('bay', []).skin, null);
  });

  // ── clip 角色對照 ──
  s.test('clip 角色：每個 UnitAction 都有對應的馬角色', () => {
    eq(HORSE_ROLE_OF_ACTION.idle, 'mount_idle');
    eq(HORSE_ROLE_OF_ACTION.move, 'gallop');
    eq(HORSE_ROLE_OF_ACTION.attack, 'attack');
    eq(HORSE_ROLE_OF_ACTION.retreat, 'retreat');
    eq(HORSE_ROLE_OF_ACTION.dodge, 'dodge');
    eq(HORSE_ROLE_OF_ACTION.fall, 'fall');
    eq(HORSE_ROLE_OF_ACTION.hit, 'hit');
  });

  s.test('clip 角色：馬的 mount／run／death 有就用，缺則降級（mount→idle、run→walk、death→hit）', () => {
    const reg = makeRegistry();
    const roles = horseRoleClips(reg.peek('horse_bay')!.resolvedClips as unknown as Record<string, any>);
    eq(roles.mount_idle, 'mount_idle');
    eq(roles.gallop, 'gallop');
    eq(roles.attack, null);        // 馬沒有 attack → null
    eq(roles.dodge, 'hit');
    eq(roles.fall, 'hit');         // death 缺 → hit
    eq(roles.death, 'hit');        // death 缺 → 降級 hit（resolver 的 fadeOut 由呼叫端讀 resolvedClips.death）
  });

  // ── 組裝計畫 ──
  s.test('組裝：騎手 guan_yu＋馬 horse_bay → ok；骨架路徑、skin、saddle 骨、馬座位正確', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 2, skin: 'sheet' });
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.plan.riderId, 'guan_yu');
    eq(r.plan.horseId, 'horse_bay');
    eq(r.plan.horseSkeletonPath, 'q-bundle/mounts/horse_bay/horse_bay');
    eq(r.plan.riderSkeletonPath, 'q-bundle/generals/guan_yu/guan_yu');
    eq(r.plan.skin, 'sheet');
    eq(r.plan.skinReason, 'requested');
    eq(r.plan.attachBone, SADDLE_BONE);
    eq(SADDLE_BONE, 'saddle');
    eq(r.plan.mountSeat.x, 120);
    eq(r.plan.mountSeat.y, 40);
    eq(r.plan.warnings.includes('saddle_bone_unverified_in_manifest'), true);
  });

  s.test('組裝：horseId 省略時用騎手 manifest 的 horse 欄位；可明確指定其他馬', () => {
    const reg = makeRegistry();
    const a = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1 });
    eq(a.ok && a.plan.horseId, 'horse_bay');
    const b = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1, horseId: 'horse_plain' });
    eq(b.ok && b.plan.horseId, 'horse_plain');
  });

  s.test('組裝：產出的 UnitSpineConfig 以馬骨架為 path、腳底 (0,0)、bobPx=0、無 castClip、clip 依角色對照', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1 });
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.path, 'q-bundle/mounts/horse_bay/horse_bay');
    eq(r.config.footOffset.x, 0);
    eq(r.config.footOffset.y, 0);
    eq(r.config.bobPx, 0);
    eq(r.config.castClip, undefined);
    eq(r.config.mirrorSkin, undefined);
    eq((r.config.clips as any).idle.name, 'mount_idle');
    eq((r.config.clips as any).move.name, 'gallop');
    eq((r.config.clips as any).fall.name, 'hit');
  });

  s.test('組裝：同一騎手連續組裝不重建 config（回傳物件穩定）', () => {
    const reg = makeRegistry();
    const a = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1 });
    const b = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1 });
    eq(a.ok && b.ok && a.plan.horseSkeletonPath === b.plan.horseSkeletonPath, true);
  });

  s.test('組裝：馬 skin 請求不存在時 plan 記下 skinReason（不默默換）', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1, skin: 'war' });
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.plan.skin, 'bay');
    eq(r.plan.skinReason, 'requested_skin_missing');
    eq(r.plan.warnings.includes('horse_skin_requested_skin_missing'), true);
  });

  // ── 失敗理由 ──
  s.test('失敗：旗標關閉 → disabled', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, OFF, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!r.ok && r.reason, 'horse_disabled');
  });

  s.test('失敗：騎手不存在 → rider_not_found；騎手本身是 kind=horse → rider_kind_mismatch', () => {
    const reg = makeRegistry();
    const a = planHorseRider(reg, ON, 'nobody', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!a.ok && a.reason, 'rider_not_found');
    const b = planHorseRider(reg, ON, 'horse_bay', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!b.ok && b.reason, 'rider_kind_mismatch');
  });

  s.test('失敗：騎乘一體包不走獨立馬 → rider_is_rideable_pack', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'pack_rider', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!r.ok && r.reason, 'rider_is_rideable_pack');
  });

  s.test('失敗：ridingTier=0 → rider_not_mounted', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 0 });
    eq(!r.ok && r.reason, 'rider_not_mounted');
  });

  s.test('失敗：騎手沒有 horse 欄位且沒指定 → horse_id_missing', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'lu_bu', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!r.ok && r.reason, 'horse_id_missing');
  });

  s.test('失敗：horse 欄位指向不存在的馬 → horse_not_found；指向 kind=general → horse_kind_mismatch', () => {
    const reg = makeRegistry();
    const a = planHorseRider(reg, ON, 'zhao_yun', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!a.ok && a.reason, 'horse_not_found');
    const b = planHorseRider(reg, ON, 'ma_chao', TEMPLATE_GEN, { ridingTier: 1 });
    eq(!b.ok && b.reason, 'horse_kind_mismatch');
  });

  s.test('失敗：馬沒有 mount_seat → horse_mount_seat_missing（不硬組）', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'guan_yu', TEMPLATE_GEN, { ridingTier: 1, horseId: 'horse_noseat' });
    eq(!r.ok && r.reason, 'horse_mount_seat_missing');
  });

  s.test('失敗：沒有舊設定模板 → no_template', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, ON, 'guan_yu', null, { ridingTier: 1 });
    eq(!r.ok && r.reason, 'no_template');
  });

  return s;
}
