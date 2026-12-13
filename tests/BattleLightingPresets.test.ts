/**
 * BattleLightingPresets — 16 組季節×日夜預設表、JSON Schema 驗證、lerp、依戰場時間取樣。
 * 純邏輯，不依賴 cc。
 */
import { assert, TestSuite } from './TestRunner';
import {
  DEFAULT_CYCLE_SEC, LIGHTING_PRESET_TABLE_V1, LightingPresetV1, Rgb, SEASONS, Season, TIMES_OF_DAY, TimeOfDay,
  validateLightingPresetTable, hexToRgb, lerpLightingPreset, easeSmooth, timeOfDayAt, sampleLighting,
  selectLightingPreset,
} from '../assets/scripts/battle/shared/battle-lighting-presets';
import { LIGHTING_PRESETS as MATH_PRESETS } from '../assets/scripts/battle/shared/BattleLightingMath';
import schemaJson from '../assets/scripts/battle/shared/battle-lighting-presets.schema.json';

const SCHEMA = schemaJson as unknown as Parameters<typeof validateLightingPresetTable>[1];

function cloneTable(): any {
  return JSON.parse(JSON.stringify(LIGHTING_PRESET_TABLE_V1));
}

function rgbNear(a: Rgb, b: Rgb, eps: number): boolean {
  return Math.abs(a[0] - b[0]) <= eps && Math.abs(a[1] - b[1]) <= eps && Math.abs(a[2] - b[2]) <= eps;
}

function presetNear(a: LightingPresetV1, b: LightingPresetV1, eps: number): boolean {
  const nums: (keyof LightingPresetV1)[] = [
    'brightness', 'contrast', 'saturation', 'lightDirX', 'lightStrengthH', 'vertStrength', 'rimStrength', 'shadowStrength',
  ];
  for (const k of nums) {
    if (Math.abs((a[k] as number) - (b[k] as number)) > eps) return false;
  }
  return rgbNear(a.ambientTint, b.ambientTint, eps) && rgbNear(a.rimColor, b.rimColor, eps);
}

function presetExact(a: LightingPresetV1, b: LightingPresetV1): boolean {
  return presetNear(a, b, 0) && JSON.stringify([a.ambientTint, a.rimColor]) === JSON.stringify([b.ambientTint, b.rimColor]);
}

export function createBattleLightingPresetsSuite(): TestSuite {
  const suite = new TestSuite('BattleLightingPresets (16 組預設表／schema／lerp／時間取樣)');

  // ── 預設表與 schema ──
  suite.test('表內恰 16 列，季×時段各一次', () => {
    assert.equals(16, LIGHTING_PRESET_TABLE_V1.presets.length);
    const keys = new Set(LIGHTING_PRESET_TABLE_V1.presets.map(r => `${r.season}/${r.time}`));
    assert.equals(16, keys.size);
    for (const s of SEASONS) for (const t of TIMES_OF_DAY) assert.isTrue(keys.has(`${s}/${t}`), `${s}/${t}`);
  });

  suite.test('表通過 JSON Schema 與語意檢查', () => {
    const errs = validateLightingPresetTable(LIGHTING_PRESET_TABLE_V1, SCHEMA);
    assert.equals(0, errs.length, errs.join(' | '));
  });

  suite.test('Schema 拒絕：列數 15、重複組合、缺欄位、多餘欄位、超界、壞色碼、版本錯', () => {
    const cases: Array<[string, (t: any) => void, RegExp]> = [
      ['列數 15', t => t.presets.pop(), /fewer than 16|missing preset/],
      ['重複組合', t => { t.presets[1].season = 'spring'; t.presets[1].time = 'dawn'; }, /duplicate preset spring\/dawn/],
      ['缺欄位', t => { delete t.presets[0].rimStrength; }, /missing required "rimStrength"/],
      ['多餘欄位', t => { t.presets[0].extra = 1; }, /unknown key "extra"/],
      ['超界亮度', t => { t.presets[0].brightness = 3; }, /> maximum 2/],
      ['負的 lightDirX 超界', t => { t.presets[0].lightDirX = -1.5; }, /< minimum -1/],
      ['壞色碼', t => { t.presets[0].ambientTint = '#GGGGGG'; }, /does not match/],
      ['版本錯', t => { t.version = 2; }, /must equal 1/],
      ['未知季節', t => { t.presets[0].season = 'monsoon'; }, /not in enum/],
    ];
    for (const [label, mutate, re] of cases) {
      const t = cloneTable();
      mutate(t);
      const errs = validateLightingPresetTable(t, SCHEMA);
      assert.isTrue(errs.length > 0, `${label}: 應該失敗`);
      assert.isTrue(errs.some(e => re.test(e)), `${label}: 錯誤訊息不符 ${re} → ${errs.join(' | ')}`);
    }
  });

  suite.test('與 BattleLightingMath 的 16 組表逐欄一致（兩份表不飄移）', () => {
    for (const r of LIGHTING_PRESET_TABLE_V1.presets) {
      const key = `${r.season}/${r.time}`;
      const m = MATH_PRESETS[key];
      assert.isDefined(m, key);
      const mine = selectLightingPreset(r.season, r.time);
      assert.isTrue(presetNear(mine, m as LightingPresetV1, 0), `${key} 與 BattleLightingMath 不一致`);
    }
  });

  // ── 顏色 ──
  suite.test('hexToRgb：#RRGGBB → 0～1；壞格式丟例外', () => {
    const c = hexToRgb('#FF8000');
    assert.isTrue(rgbNear(c, [1, 128 / 255, 0], 1e-12), `got ${c}`);
    assert.throws(() => hexToRgb('FF80'), 'short hex');
    assert.throws(() => hexToRgb('#ZZ0000'), 'non-hex');
  });

  // ── lerp ──
  const A = selectLightingPreset('spring', 'dawn');
  const B = selectLightingPreset('summer', 'night');

  suite.test('lerp：t=0 精確等於 a，t=1 精確等於 b（不殘留浮點誤差）', () => {
    assert.isTrue(presetExact(lerpLightingPreset(A, B, 0), A));
    assert.isTrue(presetExact(lerpLightingPreset(A, B, 1), B));
  });

  suite.test('lerp：t 夾在 0～1（<0 → a，>1 → b，NaN → a）', () => {
    assert.isTrue(presetExact(lerpLightingPreset(A, B, -5), A));
    assert.isTrue(presetExact(lerpLightingPreset(A, B, 7), B));
    assert.isTrue(presetExact(lerpLightingPreset(A, B, Number.NaN), A));
  });

  suite.test('lerp：中點數值與顏色在 RGB 空間取平均，且不改動輸入', () => {
    const before = JSON.stringify([A, B]);
    const mid = lerpLightingPreset(A, B, 0.5);
    assert.isTrue(Math.abs(mid.brightness - (A.brightness + B.brightness) / 2) < 1e-12);
    assert.isTrue(rgbNear(mid.rimColor, [(A.rimColor[0] + B.rimColor[0]) / 2, (A.rimColor[1] + B.rimColor[1]) / 2, (A.rimColor[2] + B.rimColor[2]) / 2], 1e-12));
    assert.equals(before, JSON.stringify([A, B]));
  });

  suite.test('easeSmooth：端點 0／1、中點 0.5、單調不減、夾界', () => {
    assert.equals(0, easeSmooth(0));
    assert.equals(1, easeSmooth(1));
    assert.isTrue(Math.abs(easeSmooth(0.5) - 0.5) < 1e-12);
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = easeSmooth(i / 100);
      assert.isTrue(v >= prev, `not monotone at ${i}`);
      prev = v;
    }
    assert.equals(0, easeSmooth(-3));
    assert.equals(1, easeSmooth(3));
  });

  // ── 時間取樣 ──
  suite.test('timeOfDayAt：四等分段落與段首進度', () => {
    const c = DEFAULT_CYCLE_SEC; // 240，每段 60
    assert.equals('dawn', timeOfDayAt(0, c).time);
    assert.equals('dawn', timeOfDayAt(59.9, c).time);
    assert.equals('noon', timeOfDayAt(60, c).time);
    assert.equals('dusk', timeOfDayAt(120, c).time);
    assert.equals('night', timeOfDayAt(180, c).time);
    assert.equals('night', timeOfDayAt(239.9, c).time);
    assert.isTrue(Math.abs(timeOfDayAt(30, c).segmentProgress - 0.5) < 1e-12);
  });

  suite.test('timeOfDayAt：循環取模、負數、NaN、自訂循環長度', () => {
    assert.equals('dawn', timeOfDayAt(240, 240).time);
    assert.equals('dawn', timeOfDayAt(480.5, 240).time);
    assert.equals('night', timeOfDayAt(-1, 240).time);
    assert.equals('dawn', timeOfDayAt(Number.NaN, 240).time);
    assert.equals('noon', timeOfDayAt(26, 100).time);
    assert.equals('dawn', timeOfDayAt(5, 0).time); // cycle ≤ 0 → 預設 240
  });

  suite.test('selectLightingPreset：未知組合丟例外', () => {
    assert.throws(() => selectLightingPreset('monsoon' as Season, 'dawn'), 'bad season');
    assert.throws(() => selectLightingPreset('spring', 'midnight' as TimeOfDay), 'bad time');
  });

  suite.test('sampleLighting：段中（非過渡區）等於該段預設', () => {
    for (const s of SEASONS) {
      const p = sampleLighting(s, 30); // dawn 中段
      assert.isTrue(presetExact(p, selectLightingPreset(s, 'dawn')), `${s} dawn`);
    }
  });

  suite.test('sampleLighting：段尾過渡在段界前後連續（每段界 ±1e-6 秒差異極小）', () => {
    for (const s of SEASONS) {
      for (const boundary of [60, 120, 180, 240]) {
        const before = sampleLighting(s, boundary - 1e-6);
        const after = sampleLighting(s, boundary + 1e-6);
        assert.isTrue(presetNear(before, after, 1e-4), `${s} @${boundary} 有跳色`);
      }
    }
  });

  suite.test('sampleLighting：過渡起點＝本段預設，過渡終點（段界）＝下一段預設', () => {
    const s: Season = 'autumn';
    // 段界前 20% 起點：progress=0.8 → u=0 → t=0
    assert.isTrue(presetNear(sampleLighting(s, 48), selectLightingPreset(s, 'dawn'), 1e-12));
    // 夜→清晨循環首尾：段界 240 等於清晨預設
    assert.isTrue(presetNear(sampleLighting(s, 239.999999), selectLightingPreset(s, 'dawn'), 1e-4));
  });

  suite.test('sampleLighting：blendFrac=0 時完全不過渡（段中與段尾都是本段預設）', () => {
    const p = sampleLighting('winter', 59.9, DEFAULT_CYCLE_SEC, 0);
    assert.isTrue(presetExact(p, selectLightingPreset('winter', 'dawn')));
  });

  suite.test('sampleLighting：所有取樣值落在 schema 範圍內（不會越界）', () => {
    for (const s of SEASONS) {
      for (let t = 0; t < 240; t += 3.7) {
        const p = sampleLighting(s, t);
        assert.inRange(p.brightness, 0, 2);
        assert.inRange(p.lightDirX, -1, 1);
        assert.inRange(p.shadowStrength, 0, 1);
        assert.inRange(p.rimStrength, 0, 1);
      }
    }
  });

  return suite;
}
