/**
 * 共用光影材質的「全場同步」核心（不依賴 cc，可單元測試）。
 *
 * 為什麼需要：Cocos 3.8.8 sp.Skeleton 會把 customMaterial 複製成「每個元件、每種 blend」各一份 MaterialInstance
 * （skeleton.ts getMaterialForBlendAndTint，快取在元件自己的 _materialCache），建立當下複製 uniform，之後不再跟著父材質。
 * 合批只比對材質 hash（不含 uniform 值），相鄰骨架會被合成一批、用第一個實例的 uniform。
 * 所以全域參數必須「同一幀寫進父材質＋所有已登記骨架的所有實例」，各實例值永遠一致，合批才不會吃錯值。
 * 父材質也要寫：之後才建立的實例（新單位、第一次出現的 multiply 槽）會從父材質複製到最新值。
 */
import { LightingPreset, LightingUniforms, presetToUniforms, RefGrid, Vec4 } from './BattleLightingMath';

/** 能寫 uniform 的對象（cc.Material / MaterialInstance 的最小介面）。 */
export interface UniformTarget {
  setProperty(name: string, value: unknown): void;
}

/** 平台轉接：測試用假物件，正式由 BattleLightingController 以 cc 實作。 */
export interface LightingSyncAdapter<S, M extends UniformTarget> {
  /** 某骨架目前已建立的材質實例（含各 blend 組合）。 */
  instancesOf(skeleton: S): Iterable<M>;
  /** 此實例是否為 multiply 槽（陰影片）。 */
  isPlate(instance: M): boolean;
  /** 骨架是否仍有效（節點銷毀後自動移除）。 */
  isAlive(skeleton: S): boolean;
  /** number[4] → 引擎要的 vec4 物件。 */
  vec4(v: Vec4): unknown;
}

export class LightingMaterialSync<S, M extends UniformTarget> {
  private readonly skeletons = new Set<S>();
  /** 已寫過的實例 → 寫入時的版本號；版本不同（或新實例）才重寫，避免每幀全量 setProperty。 */
  private written = new WeakMap<object, number>();
  private version = 0;
  private uniforms: LightingUniforms;
  private vsGrid: Vec4 = [0, 0, 8, 8];
  private vsSize: Vec4 = [180, 120, 0, 0];
  private rimTexel: Vec4 = [0.0015, 0.0015, 0, 0];
  /** 統計（測試與效能觀察）：累計 setProperty 次數。 */
  public writes = 0;

  constructor(private readonly template: UniformTarget, private readonly adapter: LightingSyncAdapter<S, M>, preset: LightingPreset) {
    this.uniforms = presetToUniforms(preset);
    this.writeAll(template, false);
  }

  register(skeleton: S): void { this.skeletons.add(skeleton); }
  unregister(skeleton: S): void { this.skeletons.delete(skeleton); }
  get size(): number { return this.skeletons.size; }

  setPreset(preset: LightingPreset): void {
    this.uniforms = presetToUniforms(preset);
    this.bump();
  }

  setGrid(grid: RefGrid, baseHeightPx: number, baseWidthPx: number): void {
    this.vsGrid = [grid.originX, grid.originY, grid.stepX, grid.stepY];
    this.vsSize = [baseHeightPx, baseWidthPx, 0, 0];
    this.bump();
  }

  setRimTexel(u: number, v: number): void {
    this.rimTexel = [u, v, 0, 0];
    this.bump();
  }

  private bump(): void {
    this.version += 1;
    this.writeAll(this.template, false);
  }

  /**
   * 每幀呼叫：把目前值寫進「尚未是最新版本」的實例（含剛被引擎建立的新實例）。
   * 沒有變化時只是走訪 Set／快取，不呼叫 setProperty。
   */
  flush(): void {
    for (const s of Array.from(this.skeletons)) {
      if (!this.adapter.isAlive(s)) { this.skeletons.delete(s); continue; }
      for (const inst of this.adapter.instancesOf(s)) {
        if (this.written.get(inst as unknown as object) === this.version) continue;
        this.writeAll(inst, this.adapter.isPlate(inst));
        this.written.set(inst as unknown as object, this.version);
      }
    }
  }

  private writeAll(target: UniformTarget, plate: boolean): void {
    const u = this.uniforms;
    const shade: Vec4 = [u.u_shade[0], u.u_shade[1], u.u_shade[2], plate ? 1 : 0];
    const v = this.adapter.vec4.bind(this.adapter);
    target.setProperty('u_ambient', v(u.u_ambient));
    target.setProperty('u_grade', v(u.u_grade));
    target.setProperty('u_shade', v(shade));
    target.setProperty('u_rim', v(u.u_rim));
    target.setProperty('u_rimTexel', v(this.rimTexel));
    target.setProperty('u_refGrid', v(this.vsGrid));
    target.setProperty('u_refSize', v(this.vsSize));
    this.writes += 7;
  }
}
