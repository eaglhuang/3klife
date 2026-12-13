/**
 * QFlagIndependence.test.ts — Q 三個旗標（qGeneralEnabled／qTroopEnabled／qHorseEnabled）互相獨立、預設全關。
 * 旗標關閉時不得碰 registry（傳 null 也不丟例外）。只用手寫假設定與假 manifest 文字，不含任何圖、骨架或 atlas。
 */
import { assert, TestSuite } from './TestRunner';
import { QGeneralRegistry, makeQBundleConfig } from '../assets/scripts/battle/shared/QGeneralRegistry';
import {
  DEFAULT_Q_WIRE_SETTINGS, parseQWireSettings, qGeneralSpineConfig, qSoldierSpineConfig, type QWireSettings,
} from '../assets/scripts/battle/shared/QGeneralWiring';
import { planHorseRider } from '../assets/scripts/battle/shared/QHorseWire';
import type { UnitSpineConfig } from '../assets/scripts/battle/shared/UnitPresentationConfig';

const eq = <T>(actual: T, expected: T): void => assert.equals(expected, actual);

const WALK = { idle: 'idle', walk: 'walk', run: null, attack: 'attack', hit: 'hit', death: null, mount: null, ride: null };
const FAKE = JSON.stringify({
  schema: 1, generated_at: '2026-12-13T00:00:00Z', scale_unit: '1H=head height px',
  generals: [
    { id: 'pang_de', status: 'PASS', dir: 'generals/pang_de/', skeleton: 'pang_de.json', one_h_px: 300,
      anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: WALK, mounted: false },
    { id: 'soldier_spear_blue', status: 'REVIEW', dir: 'generals/soldier_spear_blue/', skeleton: 'soldier_spear_blue.json', one_h_px: 298,
      anchors: { foot: [0, 0], grip: null, mount_seat: null }, slots: {}, skins: ['default'], clips: WALK, mounted: false },
  ],
});
const TEMPLATE = { path: 'spine/x', displayScale: 0.2, footOffset: { x: 0, y: 0 }, bobPx: 0, clips: {} } as unknown as UnitSpineConfig;

function makeRegistry(): QGeneralRegistry {
  const r = new QGeneralRegistry(makeQBundleConfig({ qBundleRoot: 'q-bundle' }));
  eq(r.load(FAKE).ok, true);
  return r;
}
const set = (o: Partial<QWireSettings>): QWireSettings => ({ ...DEFAULT_Q_WIRE_SETTINGS, ...o });

export function createQFlagIndependenceSuite(): TestSuite {
  const s = new TestSuite('QFlagIndependence (Q 三旗標獨立、預設關)');

  s.test('預設：qGeneralEnabled／qTroopEnabled／qHorseEnabled 皆 false；缺欄位與非布林 true 都當關', () => {
    eq(DEFAULT_Q_WIRE_SETTINGS.qGeneralEnabled, false);
    eq(DEFAULT_Q_WIRE_SETTINGS.qTroopEnabled, false);
    eq(DEFAULT_Q_WIRE_SETTINGS.qHorseEnabled, false);
    const p = parseQWireSettings({});
    eq(JSON.stringify([p.qGeneralEnabled, p.qTroopEnabled, p.qHorseEnabled]), '[false,false,false]');
    const q = parseQWireSettings({ qTroopEnabled: 'true', qHorseEnabled: 1 });
    eq(JSON.stringify([q.qTroopEnabled, q.qHorseEnabled]), '[false,false]');
  });

  s.test('parse：三個旗標各自只認布林 true，互不影響', () => {
    const p = parseQWireSettings({ qTroopEnabled: true });
    eq(JSON.stringify([p.qGeneralEnabled, p.qTroopEnabled, p.qHorseEnabled]), '[false,true,false]');
    const h = parseQWireSettings({ qHorseEnabled: true, qGeneralEnabled: true });
    eq(JSON.stringify([h.qGeneralEnabled, h.qTroopEnabled, h.qHorseEnabled]), '[true,false,true]');
  });

  s.test('獨立：只開武將（general=on, troop=off）→ 小兵 troop_disabled，武將仍可取', () => {
    const reg = makeRegistry();
    const soldier = qSoldierSpineConfig(reg, set({ qGeneralEnabled: true }), 'soldier_spear_blue', TEMPLATE, 0);
    eq(soldier.ok, false);
    eq(!soldier.ok && soldier.reason, 'troop_disabled');
    eq(qGeneralSpineConfig(reg, set({ qGeneralEnabled: true }), 'pang_de', TEMPLATE, 0).ok, true);
  });

  s.test('獨立：只開小兵（troop=on, general=off）→ 小兵可取，武將 disabled', () => {
    const reg = makeRegistry();
    const soldier = qSoldierSpineConfig(reg, set({ qTroopEnabled: true }), 'soldier_spear_blue', TEMPLATE, 0);
    eq(soldier.ok, true);
    const gen = qGeneralSpineConfig(reg, set({ qTroopEnabled: true }), 'pang_de', TEMPLATE, 0);
    eq(!gen.ok && gen.reason, 'disabled');
  });

  s.test('獨立：只開馬（horse=on）→ 小兵與武將旗標都關，但馬的組裝計畫不因小兵旗標而擋', () => {
    const reg = makeRegistry();
    const horseOnly = set({ qHorseEnabled: true });
    eq(!qSoldierSpineConfig(reg, horseOnly, 'soldier_spear_blue', TEMPLATE, 0).ok, true);
    const r = planHorseRider(reg, horseOnly, 'pang_de', TEMPLATE, { ridingTier: 1 });
    // 沒有 horse 欄位 → horse_id_missing（代表旗標已放行，失敗在資料層）
    eq(!r.ok && r.reason, 'horse_id_missing');
  });

  s.test('旗標關閉：horse 計畫回 horse_disabled，即使武將存在', () => {
    const reg = makeRegistry();
    const r = planHorseRider(reg, set({ qGeneralEnabled: true, qTroopEnabled: true }), 'pang_de', TEMPLATE, { ridingTier: 1 });
    eq(!r.ok && r.reason, 'horse_disabled');
  });

  s.test('旗標關閉時不碰 registry：傳 null 也不丟例外，回傳對應 off 理由', () => {
    const off = DEFAULT_Q_WIRE_SETTINGS;
    const nullReg = null as unknown as QGeneralRegistry;
    const a = qGeneralSpineConfig(nullReg, off, 'pang_de', TEMPLATE, 0);
    const b = qSoldierSpineConfig(nullReg, off, 'soldier_spear_blue', TEMPLATE, 0);
    const c = planHorseRider(nullReg, off, 'pang_de', TEMPLATE, { ridingTier: 1 });
    eq(!a.ok && a.reason, 'disabled');
    eq(!b.ok && b.reason, 'troop_disabled');
    eq(!c.ok && c.reason, 'horse_disabled');
  });

  s.test('三旗標全開時三條路徑各自通過（不互相覆蓋）', () => {
    const reg = makeRegistry();
    const all = set({ qGeneralEnabled: true, qTroopEnabled: true, qHorseEnabled: true });
    eq(qGeneralSpineConfig(reg, all, 'pang_de', TEMPLATE, 0).ok, true);
    eq(qSoldierSpineConfig(reg, all, 'soldier_spear_blue', TEMPLATE, 0).ok, true);
    const h = planHorseRider(reg, all, 'pang_de', TEMPLATE, { ridingTier: 1, horseId: 'pang_de' });
    // pang_de 是 kind=general 的武將，horseId 指到它本身 → horse_kind_mismatch（代表旗標已放行、失敗在資料層）
    eq(!h.ok && h.reason, 'horse_kind_mismatch');
  });

  return s;
}
