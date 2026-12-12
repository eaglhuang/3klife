/**
 * BattleLighting — 戰場 Q 版共用光影（spine-battle-lighting.effect）的純邏輯：
 * 16 組預設、lerp／過渡、節點 z 打包（與 shader decode 同式、經 float32 無損）、bounds 合併與騎乘、
 * 翻面時漸層方向不變、multiply 陰影片的 blend 推導、全場材質同步。
 */
import { assert, TestSuite } from './TestRunner';
import {
  Bounds, LIGHTING_PRESETS, LightingTransition, NEUTRAL_PRESET, SEASONS, TIMES_OF_DAY, decodeUnitZ, encodeUnitZ,
  getLightingPreset, gradeColor, hexToRgb, lerpPreset, lightFactorAt, localToWorldBounds, makeRefGrid, mergeBounds,
  mountedUnitRef, multiplyBlend, presetToUniforms, refFromBounds, sizeClassFor, sizeClassScale, timeOfDayFromPhase,
} from '../assets/scripts/battle/shared/BattleLightingMath';
import { LightingMaterialSync, UniformTarget } from '../assets/scripts/battle/shared/BattleLightingSync';

const near = (a: number, b: number, eps = 1e-6): boolean => Math.abs(a - b) <= eps;

class FakeMat implements UniformTarget {
  props: Record<string, unknown> = {};
  sets = 0;
  constructor(public plate = false) {}
  setProperty(name: string, value: unknown): void { this.props[name] = value; this.sets += 1; }
}
class FakeSkel { alive = true; cache: FakeMat[] = []; }

export function createBattleLightingSuite(): TestSuite {
  const suite = new TestSuite('BattleLighting (Q 版共用光影 shader 純邏輯)');

  // ── 預設表 ──
  suite.test('16 組預設齊全，鍵為 季/時段', () => {
    assert.equals(16, Object.keys(LIGHTING_PRESETS).length);
    for (const s of SEASONS) for (const t of TIMES_OF_DAY) assert.isTrue(!!getLightingPreset(s, t), `${s}/${t}`);
  });

  suite.test('數值照規格 §5.3（抽查春清晨、夏正午、冬夜晚）', () => {
    const a = getLightingPreset('spring', 'dawn');
    assert.equals(JSON.stringify(hexToRgb('#F2F6E4')), JSON.stringify(a.ambientTint));
    assert.equals(0.95, a.brightness); assert.equals(-0.8, a.lightDirX); assert.equals(0.12, a.lightStrengthH);
    assert.equals(0.15, a.vertStrength); assert.equals(0.5, a.rimStrength); assert.equals(0.4, a.shadowStrength);
    const b = getLightingPreset('summer', 'noon');
    assert.equals(1.1, b.brightness); assert.equals(1.1, b.contrast); assert.equals(-0.25, b.lightDirX); assert.equals(0.35, b.vertStrength);
    const c = getLightingPreset('winter', 'night');
    assert.equals(JSON.stringify(hexToRgb('#6C7CB0')), JSON.stringify(c.ambientTint));
    assert.equals(JSON.stringify(hexToRgb('#A8C0FF')), JSON.stringify(c.rimColor));
    assert.equals(0.55, c.brightness); assert.equals(0.6, c.saturation); assert.equals(0.65, c.rimStrength); assert.equals(0.28, c.shadowStrength);
  });

  suite.test('所有預設 lightDirX < 0（左亮）、夜晚比正午暗且飽和低', () => {
    for (const s of SEASONS) {
      for (const t of TIMES_OF_DAY) assert.isTrue(getLightingPreset(s, t).lightDirX < 0);
      assert.isTrue(getLightingPreset(s, 'night').brightness < getLightingPreset(s, 'noon').brightness);
      assert.isTrue(getLightingPreset(s, 'night').saturation < getLightingPreset(s, 'noon').saturation);
    }
  });

  suite.test('生活場景階段 day 對應正午，其餘同名', () => {
    assert.equals('noon', timeOfDayFromPhase('day'));
    assert.equals('dusk', timeOfDayFromPhase('dusk'));
  });

  suite.test('hexToRgb 解析與錯誤', () => {
    assert.equals(JSON.stringify([1, 128 / 255, 0]), JSON.stringify(hexToRgb('#FF8000')));
    assert.throws(() => hexToRgb('#FFF'));
  });

  suite.test('presetToUniforms 欄位對應 effect 的 uniform block', () => {
    const p = getLightingPreset('autumn', 'dusk');
    const u = presetToUniforms(p, true);
    assert.equals(p.brightness, u.u_ambient[3]);
    assert.equals(JSON.stringify([p.contrast, p.saturation, p.lightDirX, p.lightStrengthH]), JSON.stringify(u.u_grade));
    assert.equals(JSON.stringify([p.vertStrength, p.shadowStrength, 0.5, 1]), JSON.stringify(u.u_shade));
    assert.equals(p.rimStrength, u.u_rim[3]);
    assert.equals(0, presetToUniforms(p).u_shade[3]);
  });

  // ── lerp 與過渡 ──
  suite.test('lerpPreset：t=0/1 為兩端、0.5 為中點、t 超出夾住', () => {
    const a = getLightingPreset('summer', 'noon'), b = getLightingPreset('summer', 'night');
    assert.equals(JSON.stringify(a), JSON.stringify(lerpPreset(a, b, 0)));
    assert.equals(JSON.stringify(b), JSON.stringify(lerpPreset(a, b, 1)));
    assert.equals(JSON.stringify(b), JSON.stringify(lerpPreset(a, b, 3)));
    const m = lerpPreset(a, b, 0.5);
    assert.isTrue(near(m.brightness, (a.brightness + b.brightness) / 2));
    assert.isTrue(near(m.rimColor[2], (a.rimColor[2] + b.rimColor[2]) / 2));
    assert.isTrue(near(m.ambientTint[0], (a.ambientTint[0] + b.ambientTint[0]) / 2));
  });

  suite.test('LightingTransition：依時間長度前進、到點停在目標', () => {
    const a = getLightingPreset('spring', 'noon'), b = getLightingPreset('spring', 'dusk');
    const tr = new LightingTransition(a);
    tr.start(b, 2, 'linear');
    assert.isTrue(tr.active);
    tr.step(1);
    assert.isTrue(near(tr.current.brightness, (a.brightness + b.brightness) / 2));
    assert.isTrue(near(tr.progress, 0.5));
    tr.step(5);
    assert.isFalse(tr.active);
    assert.equals(JSON.stringify(b), JSON.stringify(tr.current));
    assert.isFalse(tr.step(1), '結束後 step 不再回報變化');
  });

  suite.test('LightingTransition：duration 0 立即到位；中途改目標從目前值出發（不跳色）', () => {
    const tr = new LightingTransition(NEUTRAL_PRESET);
    const night = getLightingPreset('winter', 'night');
    tr.start(night, 0);
    assert.equals(JSON.stringify(night), JSON.stringify(tr.current));
    const noon = getLightingPreset('winter', 'noon');
    tr.start(noon, 4, 'smooth');
    tr.step(2);
    const mid = tr.current.brightness;
    tr.start(getLightingPreset('winter', 'dusk'), 1, 'smooth');
    assert.isTrue(near(tr.current.brightness, mid), '改目標瞬間值不變');
    tr.step(0.0001);
    assert.isTrue(Math.abs(tr.current.brightness - mid) < 1e-3);
  });

  // ── 節點 z 打包 ──
  const grid = makeRefGrid(-640, -360, 640, 360);
  suite.test('encode/decode 往返（經 Math.fround＝頂點緩衝 float32）：參考點誤差 ≤ 半格、閃白 5 bit', () => {
    for (const [x, y, h, f] of [[0, 0, 180, 0], [-640, -360, 135, 1], [640, 360, 320, 0.5], [123.4, -77.7, 240, 0.33]]) {
      const z = encodeUnitZ(f, { x, y, width: 120, height: h }, grid, 180);
      assert.isTrue(z < 0 && z >= -2, 'z 在 [-2,-1]');
      assert.equals(Math.fround(z), z, 'z 可被 float32 精確表示');
      const d = decodeUnitZ(z, grid, 180, 120);
      assert.isTrue(d.hasRef);
      assert.isTrue(Math.abs(d.refX - x) <= grid.stepX / 2 + 1e-9, `x ${d.refX} vs ${x}`);
      assert.isTrue(Math.abs(d.refY - y) <= grid.stepY / 2 + 1e-9, `y ${d.refY} vs ${y}`);
      assert.isTrue(Math.abs(d.flash - f) <= 0.5 / 31 + 1e-9, `flash ${d.flash} vs ${f}`);
      assert.isTrue(near(d.height, 180 * sizeClassScale(sizeClassFor(h, 180))));
    }
  });

  suite.test('所有欄位極值都能解回（位元不互相溢位）', () => {
    for (let qx = 0; qx <= 255; qx += 51) for (let qy = 0; qy <= 255; qy += 85) for (const f of [0, 1]) for (const h of [100, 180, 240, 400]) {
      const ref = { x: grid.originX + qx * grid.stepX, y: grid.originY + qy * grid.stepY, width: 1, height: h };
      const d = decodeUnitZ(encodeUnitZ(f, ref, grid, 180), grid, 180, 120);
      assert.isTrue(near(d.refX, ref.x, 1e-6) && near(d.refY, ref.y, 1e-6) && d.flash === f);
    }
  });

  suite.test('沒有 ref 時為舊格式：z = 閃白強度 0～1，shader 關漸層', () => {
    assert.equals(0.7, encodeUnitZ(0.7, null, grid, 180));
    assert.equals(1, encodeUnitZ(3, null, grid, 180));
    assert.equals(0, encodeUnitZ(NaN, null, grid, 180));
    const d = decodeUnitZ(0.7, grid, 180, 120);
    assert.isFalse(d.hasRef); assert.isTrue(near(d.flash, Math.fround(0.7)));
  });

  suite.test('範圍外的參考點夾在格子邊緣，不會溢位到其他欄位', () => {
    const d = decodeUnitZ(encodeUnitZ(0, { x: 99999, y: -99999, width: 1, height: 180 }, grid, 180), grid, 180, 120);
    assert.isTrue(near(d.refX, 640, 1e-6)); assert.isTrue(near(d.refY, -360, 1e-6)); assert.equals(0, d.flash);
  });

  suite.test('高度等級：0.75/1/1.33/1.78 倍，挑對數最近', () => {
    assert.isTrue(near(sizeClassScale(0), 0.75) && near(sizeClassScale(1), 1) && near(sizeClassScale(3), 16 / 9));
    assert.equals(1, sizeClassFor(180, 180)); assert.equals(0, sizeClassFor(120, 180));
    assert.equals(2, sizeClassFor(240, 180)); assert.equals(3, sizeClassFor(400, 180)); assert.equals(1, sizeClassFor(0, 180));
  });

  // ── bounds ──
  const local: Bounds = { minX: -40, minY: 0, maxX: 80, maxY: 180 }; // 原點＝腳點，往面向前方偏（不對稱）
  suite.test('localToWorldBounds：翻面（scaleX<0）左右鏡射、min ≤ max', () => {
    const r = localToWorldBounds(local, { x: 100, y: 50 }, { x: 1, y: 1 });
    assert.equals(JSON.stringify({ minX: 60, minY: 50, maxX: 180, maxY: 230 }), JSON.stringify(r));
    const l = localToWorldBounds(local, { x: 100, y: 50 }, { x: -1, y: 1 });
    assert.equals(JSON.stringify({ minX: 20, minY: 50, maxX: 140, maxY: 230 }), JSON.stringify(l));
    const s = localToWorldBounds(local, { x: 0, y: 0 }, { x: -0.5, y: 0.5 });
    assert.equals(JSON.stringify({ minX: -40, minY: 0, maxX: 20, maxY: 90 }), JSON.stringify(s));
  });

  suite.test('mergeBounds：多個取聯集、略過 null、全空回 null', () => {
    assert.equals(null, mergeBounds(null, undefined));
    const m = mergeBounds({ minX: 0, minY: 40, maxX: 60, maxY: 200 }, null, { minX: -50, minY: 0, maxX: 90, maxY: 110 });
    assert.equals(JSON.stringify({ minX: -50, minY: 0, maxX: 90, maxY: 200 }), JSON.stringify(m));
  });

  suite.test('騎乘：騎手＋馬合併 ref；兩個骨架在交界處光照相同（無斷層）', () => {
    const horse = localToWorldBounds({ minX: -90, minY: 0, maxX: 110, maxY: 140 }, { x: 0, y: 0 }, { x: -1, y: 1 });
    const rider = localToWorldBounds({ minX: -35, minY: 0, maxX: 45, maxY: 130 }, { x: 5, y: 95 }, { x: -1, y: 1 });
    const ref = mountedUnitRef(rider, horse)!;
    assert.equals(0, ref.y); assert.equals(225, ref.height); assert.equals(200, ref.width);
    // 兩個節點寫同一個 z → shader 解出同一個 ref；交界點（騎手腿＝馬背）光照連續
    const zRider = encodeUnitZ(0, ref, grid, 180), zHorse = encodeUnitZ(0, ref, grid, 180);
    assert.equals(zRider, zHorse);
    const p = getLightingPreset('summer', 'noon');
    const d = decodeUnitZ(zRider, grid, 180, 120);
    const dRef = { x: d.refX, y: d.refY, width: d.width, height: d.height };
    assert.isTrue(near(lightFactorAt(0, 120, dRef, p), lightFactorAt(0, 120, dRef, p)));
    // 對照：若各自用自己的 bounds，同一點光照不同（規格 §6 要避免的斷層）
    const own = lightFactorAt(0, 120, refFromBounds(rider), p) - lightFactorAt(0, 120, refFromBounds(horse), p);
    assert.isTrue(Math.abs(own) > 0.1, `分開算會有斷層 ${own}`);
  });

  suite.test('騎乘：換名馬 skin 只改 bounds／ref，不改材質參數', () => {
    const p = getLightingPreset('autumn', 'noon');
    const before = JSON.stringify(presetToUniforms(p));
    const rider = { minX: -30, minY: 90, maxX: 40, maxY: 220 };
    const a = mountedUnitRef(rider, { minX: -90, minY: 0, maxX: 110, maxY: 140 })!;
    const b = mountedUnitRef(rider, { minX: -120, minY: 0, maxX: 130, maxY: 160 })!; // 較大的名馬
    assert.isTrue(a.width !== b.width);
    assert.equals(before, JSON.stringify(presetToUniforms(p)));
  });

  // ── 翻面與光向 ──
  suite.test('lightDirX < 0：畫面左側比右側亮；上方比下方亮', () => {
    const p = getLightingPreset('spring', 'dusk');
    const ref = { x: 0, y: 0, width: 120, height: 180 };
    assert.isTrue(lightFactorAt(-60, 90, ref, p) > lightFactorAt(60, 90, ref, p));
    assert.isTrue(lightFactorAt(0, 180, ref, p) > lightFactorAt(0, 0, ref, p));
    assert.isTrue(near(lightFactorAt(0, 90, ref, p), 1), '中心為中性');
    assert.isTrue(near(lightFactorAt(-60, 90, ref, p) - 1, -p.lightDirX * p.lightStrengthH), '左緣 = |dir|·強度');
    const right = { ...p, lightDirX: 0.8 };
    assert.isTrue(lightFactorAt(60, 90, ref, right) > lightFactorAt(-60, 90, ref, right), 'lightDirX > 0 右亮');
  });

  suite.test('翻面不顛倒：同一單位朝左/朝右，螢幕左緣一定比右緣亮，且對稱骨架光照場完全相同', () => {
    const p = getLightingPreset('autumn', 'dusk');
    for (const facing of [1, -1]) {
      const ref = refFromBounds(localToWorldBounds(local, { x: 200, y: 0 }, { x: facing, y: 1 }));
      assert.isTrue(lightFactorAt(ref.x - ref.width / 2, 90, ref, p) > lightFactorAt(ref.x + ref.width / 2, 90, ref, p), `facing ${facing}`);
    }
    const sym: Bounds = { minX: -60, minY: 0, maxX: 60, maxY: 180 };
    const r1 = refFromBounds(localToWorldBounds(sym, { x: 0, y: 0 }, { x: 1, y: 1 }));
    const r2 = refFromBounds(localToWorldBounds(sym, { x: 0, y: 0 }, { x: -1, y: 1 }));
    for (const x of [-60, -20, 0, 35, 60]) for (const y of [0, 90, 180]) assert.isTrue(near(lightFactorAt(x, y, r1, p), lightFactorAt(x, y, r2, p)));
  });

  suite.test('對照：若用貼圖/本地座標算漸層，翻面後亮側會跑到右邊（證明世界座標必要）', () => {
    const p = getLightingPreset('autumn', 'dusk');
    const ref = { x: 0, y: 0, width: 120, height: 180 };
    // 本地座標 lx=-60（骨架左手側），翻面後世界 x=+60
    const localBased = (lx: number): number => lightFactorAt(lx, 90, ref, p);
    const worldBased = (lx: number, facing: number): number => lightFactorAt(lx * facing, 90, ref, p);
    assert.isTrue(localBased(-60) > localBased(60));
    assert.isTrue(worldBased(-60, -1) < worldBased(60, -1), '翻面後本地左側在螢幕右側 → 較暗（正確）');
  });

  suite.test('gradeColor：中性預設不改色；夜晚變暗', () => {
    const c: [number, number, number] = [0.6, 0.4, 0.2];
    const n = gradeColor(c, 1, NEUTRAL_PRESET);
    assert.isTrue(near(n[0], 0.6) && near(n[1], 0.4) && near(n[2], 0.2));
    const night = gradeColor(c, 1, getLightingPreset('spring', 'night'));
    assert.isTrue(night[0] + night[1] + night[2] < 1.2);
  });

  // ── multiply 陰影片 ──
  suite.test('multiply 推導：straight 輸出在 rgb > a 時會變亮；premultiplied 輸出一律不變亮', () => {
    const dst = 0.8, a = 0.3, rgb = 0.6; // 半透明、偏亮的陰影片顏色
    const straight = multiplyBlend(rgb, a, dst);
    const premul = multiplyBlend(rgb * a, a, dst);
    assert.isTrue(straight > dst, `straight 變亮 ${straight}`);
    assert.isTrue(premul <= dst, `premultiplied 變暗 ${premul}`);
    assert.isTrue(near(premul, dst * (1 - a * (1 - rgb))), '= dst·(1 - a·(1-rgb))，即標準 multiply 疊加');
    for (const r of [0, 0.25, 0.5, 0.75, 1]) for (const al of [0, 0.2, 0.5, 1]) assert.isTrue(multiplyBlend(r * al, al, dst) <= dst + 1e-12);
  });

  suite.test('陰影深淺：shadowStrength/0.5 為 alpha 倍率，越大越暗', () => {
    const dst = 0.8, rgb = 0.3, a = 0.5;
    const plate = (s: number): number => { const pa = Math.min(1, a * Math.min(2, s / 0.5)); return multiplyBlend(rgb * pa, pa, dst); };
    assert.isTrue(plate(0.6) < plate(0.5) && plate(0.5) < plate(0.28));
    assert.isTrue(near(plate(0), dst));
  });

  // ── 全場材質同步 ──
  const adapter = {
    instancesOf: (s: FakeSkel) => s.cache,
    isPlate: (m: FakeMat) => m.plate,
    isAlive: (s: FakeSkel) => s.alive,
    vec4: (v: number[]) => v.slice(),
  };
  suite.test('同步：父材質與所有實例同值；multiply 實例 u_shade.w = 1、其他 0', () => {
    const tpl = new FakeMat();
    const sync = new LightingMaterialSync<FakeSkel, FakeMat>(tpl, adapter, NEUTRAL_PRESET);
    const s1 = new FakeSkel(), s2 = new FakeSkel();
    s1.cache.push(new FakeMat(), new FakeMat(true)); s2.cache.push(new FakeMat());
    sync.register(s1); sync.register(s2);
    sync.setPreset(getLightingPreset('summer', 'dusk'));
    sync.flush();
    const want = JSON.stringify(tpl.props.u_ambient);
    for (const m of [...s1.cache, ...s2.cache]) {
      assert.equals(want, JSON.stringify(m.props.u_ambient));
      assert.equals(m.plate ? 1 : 0, (m.props.u_shade as number[])[3]);
    }
    assert.equals(0, (tpl.props.u_shade as number[])[3]);
  });

  suite.test('同步：沒變化不重寫；引擎後來才建的新實例（新 multiply 槽）下一次 flush 補寫；失效骨架移除', () => {
    const tpl = new FakeMat();
    const sync = new LightingMaterialSync<FakeSkel, FakeMat>(tpl, adapter, NEUTRAL_PRESET);
    const s = new FakeSkel(); s.cache.push(new FakeMat());
    sync.register(s); sync.flush();
    const n = s.cache[0].sets;
    sync.flush(); sync.flush();
    assert.equals(n, s.cache[0].sets, '版本相同不重寫');
    const late = new FakeMat(true); s.cache.push(late);
    sync.flush();
    assert.equals(1, (late.props.u_shade as number[])[3]);
    s.alive = false; sync.flush();
    assert.equals(0, sync.size);
  });

  suite.test('同步：參考格與基準尺寸寫進 u_refGrid / u_refSize', () => {
    const tpl = new FakeMat();
    const sync = new LightingMaterialSync<FakeSkel, FakeMat>(tpl, adapter, NEUTRAL_PRESET);
    sync.setGrid(grid, 200, 130);
    assert.equals(JSON.stringify([grid.originX, grid.originY, grid.stepX, grid.stepY]), JSON.stringify(tpl.props.u_refGrid));
    assert.equals(JSON.stringify([200, 130, 0, 0]), JSON.stringify(tpl.props.u_refSize));
  });

  return suite;
}
