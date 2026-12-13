/**
 * QHorseManifest.test.ts — manifest 讀取獨立馬（horse_* 與 <武將>__horse_<skin>）與騎手＋馬組裝（ma_dai／machao）。
 * 只用手寫假 manifest 文字，不含任何圖、骨架或 atlas；真實 manifest 不在本 repo，需實機驗證。
 */
import { assert, TestSuite } from './TestRunner';
import { inferKindFromId } from '../assets/scripts/battle/shared/QBundleManifest';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { DEFAULT_Q_WIRE_SETTINGS, type QWireSettings } from '../assets/scripts/battle/shared/QGeneralWiring';
import { planHorseRider, selectHorseSkin } from '../assets/scripts/battle/shared/QHorseWire';
import type { UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);
const J = (v: unknown): string => JSON.stringify(v);

const ON: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: true, qTroopEnabled: true, qHorseEnabled: true };
const OFF: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS };
const TEMPLATE = { path: 'spine/legacy', displayScale: 0.22, footOffset: { x: 3, y: 0 }, bobPx: 4, clips: {} } as unknown as UnitSpineConfig;

const WALK = { idle: 'idle', walk: 'walk', run: null, attack: 'attack', hit: 'hit', death: null, mount: null, ride: null };
const HORSE_CLIPS = { idle: null, walk: 'walk', run: 'gallop', attack: 'attack', hit: 'hit', death: 'death', mount: 'mount_idle', ride: null };
const gen = (id: string, horse: string | null, status = 'PASS'): Record<string, unknown> => ({
  id, status, dir: `generals/${id}/`, skeleton: `${id}.json`, one_h_px: 300,
  anchors: { foot: [200, 900], grip: [260, 600], mount_seat: null }, slots: {}, skins: ['default', 'hand_mirror'],
  clips: WALK, mounted: false, horse,
});
const horse = (id: string, skins: string[], seat: number[] | null, status = 'REVIEW'): Record<string, unknown> => ({
  id, kind: 'horse', status, dir: `horses/${id}/`, skeleton: `${id}.json`, one_h_px: null,
  anchors: { foot: null, grip: null, mount_seat: seat }, slots: {}, skins, clips: HORSE_CLIPS, mounted: false, horse: null,
});

const FAKE = J({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    gen('ma_dai', 'ma_dai__horse_bay'),
    gen('machao', 'machao__horse_bay'),
    gen('zhao_yun', null),
    gen('ma_dai_draft', 'ma_dai__horse_draft', 'DRAFT'),
    horse('ma_dai__horse_bay', ['default', 'bay', 'sheet'], [120, 300]),
    horse('machao__horse_bay', ['default', 'bay', 'war'], [118, 302]),
    horse('ma_dai__horse_draft', ['default', 'bay'], [120, 300], 'DRAFT'),
    horse('horse_noseat', ['default', 'bay'], null),
  ],
});

function reg(): QGeneralRegistry {
  const r = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle' }));
  eq(r.load(FAKE).ok, true);
  return r;
}

export function createQHorseManifestSuite(): TestSuite {
  const s = new TestSuite('QHorseManifest (獨立馬條目與騎手組裝)');

  s.test('inferKindFromId：soldier_* → soldier；horse_* 與 __horse_ → horse；其餘 general', () => {
    eq(inferKindFromId('soldier_spear_blue'), 'soldier');
    eq(inferKindFromId('horse_bay'), 'horse');
    eq(inferKindFromId('ma_dai__horse_bay'), 'horse');
    eq(inferKindFromId('ma_dai'), 'general');
    eq(inferKindFromId('zhao_yun'), 'general');
  });

  s.test('manifest 無 kind 欄位時，registry 依 id 推斷 horse；明寫 kind 以明寫為準', () => {
    const r = reg();
    eq(r.peek('ma_dai__horse_bay')?.kind, 'horse');
    eq(r.peek('ma_dai')?.kind, 'general');
    eq(r.peek('horse_noseat')?.kind, 'horse');
  });

  s.test('騎手 ma_dai＋ma_dai__horse_bay：預設 skin bay、attachBone saddle、座位保留馬圖座標', () => {
    const r = planHorseRider(reg(), ON, 'ma_dai', TEMPLATE, { ridingTier: 1 });
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.plan.horseId, 'ma_dai__horse_bay');
    eq(r.plan.skin, 'bay');
    eq(r.plan.attachBone, 'saddle');
    eq(J(r.plan.mountSeat), J({ x: 120, y: 300 }));
    eq(r.plan.horseSkeletonPath, 'q-bundle/horses/ma_dai__horse_bay/ma_dai__horse_bay');
    eq(r.config.path, 'q-bundle/horses/ma_dai__horse_bay/ma_dai__horse_bay');
    eq(r.config.footOffset.x, 0);
  });

  s.test('machao 的馬 skin 請求 war → 採用 war；請求 sheet（machao 沒有）→ 改 bay 並記 requested_skin_missing', () => {
    const reg0 = reg();
    const w = planHorseRider(reg0, ON, 'machao', TEMPLATE, { ridingTier: 1, skin: 'war' });
    eq(w.ok && w.plan.skin, 'war');
    eq(w.ok && w.plan.skinReason, 'requested');
    const sh = planHorseRider(reg0, ON, 'machao', TEMPLATE, { ridingTier: 1, skin: 'sheet' });
    eq(sh.ok && sh.plan.skin, 'bay');
    eq(sh.ok && sh.plan.skinReason, 'requested_skin_missing');
  });

  s.test('selectHorseSkin：未知 skin 名 → unknown_horse_skin；只有 default 的馬 → default；沒有任何 skin → null', () => {
    eq(selectHorseSkin('zebra', ['bay', 'sheet']).skin, 'bay');
    eq(selectHorseSkin('zebra', ['bay', 'sheet']).reason, 'unknown_horse_skin');
    eq(selectHorseSkin(null, ['default']).skin, 'default');
    eq(selectHorseSkin(null, []).skin, null);
  });

  s.test('horse_noseat 沒有 mount_seat → horse_mount_seat_missing（不硬組，退回舊騎乘包）', () => {
    const r = reg();
    const got = planHorseRider(r, ON, 'ma_dai', TEMPLATE, { ridingTier: 1, horseId: 'horse_noseat' });
    eq(!got.ok && got.reason, 'horse_mount_seat_missing');
  });

  s.test('馬條目 DRAFT（未放行）→ status_not_allowed；騎手 horse 欄位指向的馬不存在 → horse_not_found', () => {
    const r = reg();
    const draft = planHorseRider(r, ON, 'ma_dai_draft', TEMPLATE, { ridingTier: 1 });
    eq(!draft.ok && draft.reason, 'status_not_allowed');
    const missing = planHorseRider(r, ON, 'zhao_yun', TEMPLATE, { ridingTier: 1, horseId: 'nope__horse_bay' });
    eq(!missing.ok && missing.reason, 'horse_not_found');
  });

  s.test('騎手沒有 horse 欄位 → horse_id_missing；騎手不在表內 → rider_not_found；ridingTier=0 → rider_not_mounted', () => {
    const r = reg();
    const noHorse = planHorseRider(r, ON, 'zhao_yun', TEMPLATE, { ridingTier: 1 });
    eq(!noHorse.ok && noHorse.reason, 'horse_id_missing');
    const nf = planHorseRider(r, ON, 'nobody', TEMPLATE, { ridingTier: 1 });
    eq(!nf.ok && nf.reason, 'rider_not_found');
    const walk = planHorseRider(r, ON, 'ma_dai', TEMPLATE, { ridingTier: 0 });
    eq(!walk.ok && walk.reason, 'rider_not_mounted');
  });

  s.test('騎手是 kind=horse 條目 → rider_kind_mismatch；指定 horseId 是武將 → horse_kind_mismatch', () => {
    const r = reg();
    const a = planHorseRider(r, ON, 'ma_dai__horse_bay', TEMPLATE, { ridingTier: 1 });
    eq(!a.ok && a.reason, 'rider_kind_mismatch');
    const b = planHorseRider(r, ON, 'ma_dai', TEMPLATE, { ridingTier: 1, horseId: 'zhao_yun' });
    eq(!b.ok && b.reason, 'horse_kind_mismatch');
  });

  s.test('馬的 clip 角色：gallop／mount_idle 取馬自己的 clip；沒有 ride 時 idle 用 mount_idle', () => {
    const r = planHorseRider(reg(), ON, 'ma_dai', TEMPLATE, { ridingTier: 1 });
    eq(r.ok && J(r.plan.roleClips.mount_idle), J('mount_idle'));
    eq(r.ok && J(r.plan.roleClips.gallop), J('gallop'));
    eq(r.ok && J(r.plan.roleClips.death), J('death'));
    eq(r.ok && r.config.clips.idle.name, 'mount_idle');
    eq(r.ok && r.config.clips.move.name, 'gallop');
  });

  s.test('旗標：horse 關閉（只開 general）→ horse_disabled；全關時不碰 registry', () => {
    const r = reg();
    const off = planHorseRider(r, { ...ON, qHorseEnabled: false }, 'ma_dai', TEMPLATE, { ridingTier: 1 });
    eq(!off.ok && off.reason, 'horse_disabled');
    const nul = planHorseRider(null as unknown as QGeneralRegistry, OFF, 'ma_dai', TEMPLATE, { ridingTier: 1 });
    eq(!nul.ok && nul.reason, 'horse_disabled');
  });

  return s;
}
