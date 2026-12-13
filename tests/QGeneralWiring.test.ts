/**
 * QGeneralWiring.test.ts — Q 武將接進戰場的判斷（旗標開關、找不到武將的 fallback、clip 降級）。
 * 只用手寫的假 manifest 文字與假舊設定，不含任何資產資料。
 */
import { assert, TestSuite } from './TestRunner';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import { DEFAULT_Q_WIRE_SETTINGS, parseQWireSettings, qGeneralSpineConfig, type QWireSettings } from '../assets/scripts/battle/shared/QGeneralWiring';
import type { UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

/** 實際值在前、期望值在後的薄包裝（TestRunner 的 assert.equals 是期望值在前）。 */
const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

const ON: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: true, qTroopEnabled: true, qHorseEnabled: true };
const OFF: QWireSettings = { ...DEFAULT_Q_WIRE_SETTINGS, qGeneralEnabled: false, qTroopEnabled: false, qHorseEnabled: false };

const FULL = { idle: 'idle', walk: 'walk', run: 'run', attack: 'attack', hit: 'hit', death: 'death', mount: null, ride: null };
const FAKE = JSON.stringify({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    { id: 'pang_de', name: '龐德', status: 'PASS', dir: 'generals/pang_de/', skeleton: 'pang_de.json', atlas: 'pang_de.atlas',
      one_h_px: 120, anchors: { foot: [3, -4], grip: null, mount_seat: null }, slots: {}, clips: FULL, mounted: false },
    { id: 'no_idle', status: 'PASS', dir: 'generals/no_idle/', skeleton: 'n.json', one_h_px: 120,
      anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, clips: { idle: null, walk: 'walk', run: null, attack: null, hit: null, death: null, mount: null, ride: null }, mounted: false },
    { id: 'bare', status: 'PASS', dir: 'generals/bare/', skeleton: 'b.json', one_h_px: 120,
      anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, clips: { idle: 'idle', walk: null, run: 'run', attack: null, hit: null, death: null, mount: null, ride: null }, mounted: false },
    { id: 'draft_guy', status: 'DRAFT', dir: 'generals/draft_guy/', skeleton: 'd.json', clips: FULL },
    { id: 'no_skel', status: 'PASS', dir: 'generals/no_skel/', clips: FULL },
  ],
});

/** 舊步行設定（generalSpineConfig 的結果）；只用來檢查調諧值有沒有被沿用。 */
const TEMPLATE = {
  path: 'spine/generals/pang_de/pang_de', displayScale: 0.22, labelToFoot: 230, footOffset: { x: 9, y: 0 },
  walkGroundSpeed: 93.33, speedMultiplier: 2, maxAnimationSpeed: 1.6, mirrorSkin: 'hand_mirror', clips: {},
} as unknown as UnitSpineConfig;

function makeRegistry(): QGeneralRegistry {
  const r = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle' }));
  const res = r.load(FAKE);
  eq(res.ok, true);
  return r;
}

export function createQGeneralWiringSuite(): TestSuite {
  const s = new TestSuite('QGeneralWiring (Q 武將接進戰場)');

  // ── 旗標 ──
  s.test('旗標預設關閉；只有布林 true 才開', () => {
    eq(DEFAULT_Q_WIRE_SETTINGS.qGeneralEnabled, false);
    eq(parseQWireSettings(null).qGeneralEnabled, false);
    eq(parseQWireSettings({}).qGeneralEnabled, false);
    eq(parseQWireSettings({ qGeneralEnabled: 'true' }).qGeneralEnabled, false);
    eq(parseQWireSettings({ qGeneralEnabled: 1 }).qGeneralEnabled, false);
    eq(parseQWireSettings({ qGeneralEnabled: true }).qGeneralEnabled, true);
  });

  s.test('旗標關閉時一律 disabled，即使武將存在', () => {
    const r = qGeneralSpineConfig(makeRegistry(), OFF, 'pang_de', TEMPLATE);
    eq(r.ok, false);
    if (!r.ok) eq(r.reason, 'disabled');
  });

  s.test('旗標關閉且表是空的，也不丟例外', () => {
    const r = qGeneralSpineConfig(new QGeneralRegistry(), OFF, 'pang_de', TEMPLATE);
    eq(r.ok, false);
  });

  // ── 正常路徑 ──
  s.test('開啟且武將存在：路徑、縮放、腳底由 Q 資料組出，調諧值沿用舊設定', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', TEMPLATE);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.path, 'q-bundle/generals/pang_de/pang_de');
    eq(r.config.displayScale, 24 / 120);
    // loader-review 修正：Q 骨架 root＝腳底，footOffset 恆為 (0,0)，不再取 anchors.foot 的圖像座標。
    eq(r.config.footOffset.x, 0);
    eq(r.config.walkGroundSpeed, 93.33);
    eq(r.config.maxAnimationSpeed, 1.6);
    eq(r.config.clips.idle.name, 'idle');
    eq(r.config.clips.move.name, 'walk');
    eq(r.config.clips.fall.name, 'death');
  });

  s.test('同一武將連續取用回傳同一物件（overlay 以 path 判斷換骨架，不會每幀重建）', () => {
    const reg = makeRegistry();
    const a = qGeneralSpineConfig(reg, ON, 'pang_de', TEMPLATE);
    const b = qGeneralSpineConfig(reg, ON, 'pang_de', TEMPLATE);
    eq(a.ok && b.ok && a.config === b.config, true);
  });

  // ── fallback ──
  s.test('找不到武將 → general_not_found（不丟例外）', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'nobody', TEMPLATE);
    eq(r.ok, false);
    if (!r.ok) eq(r.reason, 'general_not_found');
  });

  s.test('id 為空 → invalid_id；表為空 → registry_empty', () => {
    const reg = makeRegistry();
    const a = qGeneralSpineConfig(reg, ON, '', TEMPLATE);
    const b = qGeneralSpineConfig(new QGeneralRegistry(), ON, 'pang_de', TEMPLATE);
    eq(!a.ok && a.reason === 'invalid_id', true);
    eq(!b.ok && b.reason === 'registry_empty', true);
  });

  s.test('DRAFT 狀態預設不允許 → status_not_allowed', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'draft_guy', TEMPLATE);
    eq(!r.ok && r.reason === 'status_not_allowed', true);
  });

  s.test('manifest 沒有 skeleton 欄位 → skeleton_missing', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'no_skel', TEMPLATE);
    eq(!r.ok && r.reason === 'skeleton_missing', true);
  });

  s.test('沒有舊設定可沿用 → no_template', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', null);
    eq(!r.ok && r.reason === 'no_template', true);
  });

  s.test('骨架路徑已載入失敗 → path_failed，退回舊骨架', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', TEMPLATE, 0, p => p === 'q-bundle/generals/pang_de/pang_de');
    eq(!r.ok && r.reason === 'path_failed', true);
  });

  s.test('騎乘（ridingTier>0）暫不走 Q 路徑 → mounted_not_wired', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'pang_de', TEMPLATE, 2);
    eq(!r.ok && r.reason === 'mounted_not_wired', true);
  });

  s.test('idle 缺失 → idle_clip_missing（整體退回舊骨架）', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'no_idle', TEMPLATE);
    eq(!r.ok && r.reason === 'idle_clip_missing', true);
  });

  // ── clip 降級 ──
  s.test('clip 降級：缺 walk 改用 run；缺 attack／hit 以 idle 替代；缺 death 落到 hit', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'bare', TEMPLATE);
    eq(r.ok, true);
    if (!r.ok) return;
    eq(r.config.clips.move.name, 'run');
    eq(r.config.clips.attack.name, 'idle');
    eq(r.config.clips.hit.name, 'idle');
    eq(r.config.clips.fall.name, 'idle');
  });

  s.test('降級原因寫進 warnings（給整合驗收看）', () => {
    const r = qGeneralSpineConfig(makeRegistry(), ON, 'bare', TEMPLATE);
    eq(r.ok, true);
    if (r.ok) eq(r.warnings.some(w => w.includes('attack')), true);
  });

  return s;
}
