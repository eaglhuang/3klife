import { EffectAsset, Material, Vec4, gfx, resources, sp } from 'cc';
import {
  LightingPreset, LightingTransition, NEUTRAL_PRESET, RefGrid, Season, TimeOfDay, TransitionEase, UnitRef,
  encodeUnitZ, getLightingPreset, makeRefGrid,
} from '../shared/BattleLightingMath';
import { LightingMaterialSync, LightingSyncAdapter } from '../shared/BattleLightingSync';

/**
 * 戰場 Q 版共用光影控制器（spine-battle-lighting.effect）。
 *
 * - 全場共用「一份」父材質，指給所有單位 sp.Skeleton.customMaterial；季節／時段參數一次寫入全場（見 BattleLightingSync）。
 * - 逐單位資料不走 uniform：用 unitZ() 把參考點＋閃白打包成節點 z（enableBatch 下合批不拆）。
 * - 閃白保留：unitZ(flash, null) 回傳舊格式 z（= 閃白強度），與 spine-hit-flash 相同。
 *
 * 戰場端用法（詳見 docs/battle-q-lighting-shader.md）：
 *   const light = BattleLightingController.shared;
 *   light.load(() => { skeleton.customMaterial = light.material; light.register(skeleton); });
 *   light.setReferenceArea(minX, minY, maxX, maxY);       // overlay 世界座標可用範圍（棋盤外擴）
 *   light.setPreset('autumn', 'dusk', 3);                  // 3 秒過渡
 *   // 每幀：light.update(dt)；設定單位位置時 node.setPosition(x, y, light.unitZ(flash, ref))
 */

export interface LightingMaterialOptions {
  /** 與 sp.Skeleton.premultipliedAlpha 一致（預設 false＝現行戰場設定）。 */
  spinePma?: boolean;
  /** 圖集貼圖已預乘（atlas pma: true）。 */
  atlasPma?: boolean;
  /** shader 邊緣亮邊（多 4 次取樣；低階機可關）。 */
  rimEdge?: boolean;
}

const EFFECT_PATH = 'effects/spine-battle-lighting';

/** 讀元件私有的材質實例快取（引擎 3.8.8 skeleton.ts `_materialCache: {[blendKey]: MaterialInstance}`）。 */
function cachedInstances(skeleton: sp.Skeleton): Material[] {
  const cache = (skeleton as unknown as { _materialCache?: Record<string, Material> })._materialCache;
  if (!cache) return [];
  const out: Material[] = [];
  for (const key in cache) { const m = cache[key]; if (m) out.push(m); }
  return out;
}

function isMultiplyInstance(m: Material): boolean {
  const target = m.passes?.[0]?.blendState?.targets?.[0];
  return !!target && target.blendSrc === gfx.BlendFactor.DST_COLOR;
}

const adapter: LightingSyncAdapter<sp.Skeleton, Material> = {
  instancesOf: cachedInstances,
  isPlate: isMultiplyInstance,
  isAlive: (s) => !!s && s.isValid && !!s.node?.isValid,
  vec4: (v) => new Vec4(v[0], v[1], v[2], v[3]),
};

export class BattleLightingController {
  private static _shared: BattleLightingController | null = null;
  static get shared(): BattleLightingController {
    if (!this._shared) this._shared = new BattleLightingController();
    return this._shared;
  }

  private _material: Material | null = null;
  private sync: LightingMaterialSync<sp.Skeleton, Material> | null = null;
  private loading = false;
  private readonly waiters: Array<(m: Material | null) => void> = [];
  private readonly transition = new LightingTransition(NEUTRAL_PRESET);
  private grid: RefGrid | null = null;
  private baseHeight = 180;
  private baseWidth = 120;
  private shadowListeners: Array<(strength: number) => void> = [];
  /** 過渡中寫材質的最短間隔（秒）；0 = 每幀。全場 setProperty 次數 ≈ 骨架數 × 實例數 × 7。 */
  public minWriteIntervalSec = 1 / 30;
  private sinceWrite = 0;

  get material(): Material | null { return this._material; }
  get current(): LightingPreset { return this.transition.current; }
  get transitioning(): boolean { return this.transition.active; }

  /** 載入 effect 並建立共用父材質；重複呼叫只載一次。 */
  load(onReady: (material: Material | null) => void, options: LightingMaterialOptions = {}): void {
    if (this._material) { onReady(this._material); return; }
    this.waiters.push(onReady);
    if (this.loading) return;
    this.loading = true;
    resources.load(EFFECT_PATH, EffectAsset, (err, effectAsset) => {
      this.loading = false;
      if (err || !effectAsset) { for (const w of this.waiters.splice(0)) w(null); return; }
      const material = new Material();
      material.initialize({
        effectAsset,
        defines: { SPINE_PMA: !!options.spinePma, ATLAS_PMA: !!options.atlasPma, USE_RIM_EDGE: options.rimEdge !== false },
      });
      this._material = material;
      this.sync = new LightingMaterialSync(material, adapter, this.transition.current);
      if (this.grid) this.sync.setGrid(this.grid, this.baseHeight, this.baseWidth);
      for (const w of this.waiters.splice(0)) w(material);
    });
  }

  /**
   * 單位骨架「套上共用材質之後」登記（設 customMaterial 會清空元件的實例快取，順序不能反）；
   * 之後全域參數變更會同步到它的所有材質實例。
   * 同時預先建立 multiply 實例並立刻寫好陰影片旗標：引擎是在渲染時才建實例，若等 update() 補寫，
   * 陰影片第一次出現的那一幀會被當成一般像素畫（straight 色進 multiply 因子 → 變亮一幀）。
   */
  register(skeleton: sp.Skeleton): void {
    if (!this.sync) return;
    const s = skeleton as unknown as { getMaterialForBlendAndTint?: (src: number, dst: number, type: number) => unknown; useTint?: boolean };
    // 3.8.8 skeleton.ts：key = `${type}/${src}/${dst}`，type 0 = COLORED_TEXTURED、1 = TWO_COLORED
    s.getMaterialForBlendAndTint?.(gfx.BlendFactor.DST_COLOR, gfx.BlendFactor.ONE_MINUS_SRC_ALPHA, s.useTint ? 1 : 0);
    this.sync.register(skeleton);
    this.sync.flush();
  }
  unregister(skeleton: sp.Skeleton): void { this.sync?.unregister(skeleton); }

  /** 參考點量化範圍：overlay 世界座標下單位可能出現的矩形（每格 = 範圍/255）。戰場尺寸改變時重設。 */
  setReferenceArea(minX: number, minY: number, maxX: number, maxY: number): void {
    this.grid = makeRefGrid(minX, minY, maxX, maxY);
    this.sync?.setGrid(this.grid, this.baseHeight, this.baseWidth);
  }

  /** 基準單位高、寬（世界 px，例：一般武將 180×120）；高度等級 0.75/1/1.33/1.78 倍以此為基準。 */
  setBaseUnitSize(heightPx: number, widthPx: number): void {
    this.baseHeight = heightPx; this.baseWidth = widthPx;
    if (this.grid) this.sync?.setGrid(this.grid, heightPx, widthPx);
  }

  /** 亮邊取樣距離：rimPx 圖集像素 / 圖集頁尺寸（合併圖集頁 1024 或 2048）。 */
  setRimWidth(rimTexels: number, pageWidth: number, pageHeight: number): void {
    this.sync?.setRimTexel(rimTexels / Math.max(1, pageWidth), rimTexels / Math.max(1, pageHeight));
  }

  /** 切到某季節／時段；durationSec > 0 時從目前畫面值平滑過渡。 */
  setPreset(season: Season, time: TimeOfDay, durationSec = 0, ease: TransitionEase = 'smooth'): void {
    this.setPresetValues(getLightingPreset(season, time), durationSec, ease);
  }

  /** 直接給一組數值（實機調參用）。 */
  setPresetValues(preset: LightingPreset, durationSec = 0, ease: TransitionEase = 'smooth'): void {
    this.transition.start(preset, durationSec, ease);
    if (durationSec <= 0) this.push();
  }

  /** 每幀呼叫（戰場 update）。過渡中依 minWriteIntervalSec 節流寫入；並把值補寫給新建立的材質實例。 */
  update(dt: number): void {
    if (this.transition.active) {
      this.transition.step(dt);
      this.sinceWrite += dt;
      if (!this.transition.active || this.sinceWrite >= this.minWriteIntervalSec) this.push();
    }
    this.sync?.flush();
  }

  /** 戰場接地影子等跟著陰影深淺變（規格 §4）；回傳取消函式。 */
  onShadowStrength(cb: (strength: number) => void): () => void {
    this.shadowListeners.push(cb);
    cb(this.transition.current.shadowStrength);
    return () => { this.shadowListeners = this.shadowListeners.filter(x => x !== cb); };
  }

  /**
   * 節點 z：有 ref（bounds 底部中心＋寬高，世界座標）時打包參考點＋閃白；ref 為 null 時回傳舊格式（純閃白）。
   * 騎乘：騎手與馬用 mountedUnitRef() 算同一個 ref，兩個節點寫同一個 z。
   */
  unitZ(flash: number, ref: UnitRef | null): number {
    return encodeUnitZ(flash, ref, this.grid, this.baseHeight);
  }

  private push(): void {
    this.sinceWrite = 0;
    const p = this.transition.current;
    this.sync?.setPreset(p);
    for (const cb of this.shadowListeners) cb(p.shadowStrength);
  }
}
