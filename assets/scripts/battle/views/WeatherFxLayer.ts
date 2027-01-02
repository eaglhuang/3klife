// PROG-2-10393：戰場天氣視覺層（2D 疊層）。晴／雨／雷雨／霧／大風／夜各有一組輕量粒子。
// 層級：Canvas 底下、緊貼單位疊層（UnitOverlayRoot）下方 → 在棋盤之上、單位／跳字／HUD 之下，不遮擋任何互動內容。
// 手機優先：整層只用一張程式產生的 64x64 小貼圖；線條與漣漪走 Graphics，小點／光暈／霧／色罩是共用貼圖的 Sprite 池。
// draw call 上限 3：[色罩＋霧團 Sprite 批次] → [Graphics 線條與漣漪] → [光暈＋小點＋雷閃 Sprite 批次]。換天氣只換參數，節點池重用；離場整個釋放。
import { Color, Graphics, JsonAsset, Layers, Node, Rect, resources, Size, Sprite, SpriteFrame, Texture2D, UITransform, sys, view } from 'cc';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';
import {
  BlobParticle, FlashState, FxColor, WeatherFxConfig, WeatherFxSpec, WeatherFxTier, WeatherParticles,
  applySmallScreen, blobAlphaNow, clampToHalf, collectStreaksByTone, isBlobOnScreen, isDotDrawable, createFlashState, dotAlphaNow, dotSwayX, parseWeatherFxConfig, resolveWeatherFxSpec,
  RIPPLE_FLATNESS, rippleAlphaNow, rippleRadiusNow,
  DotParticle, WEATHER_DISC_TEX, weatherDiscAlpha, weatherDiscNodeSize, weatherDotPoolNeed, weatherThrottleDt,
  spawnWeatherParticles, stepFlash, stepWeatherParticles, streakAlphaForTone, streakDirection, weatherFxTierFor,
  weatherMinDesignSize, weatherPhysicalPx, weatherPlayfieldSize,
  WEATHER_DOT_PX_MAX, WEATHER_DOT_PX_MIN, WEATHER_DOT_PX_PER_FRAME_H, WEATHER_LINE_PX_MAX, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_PER_FRAME_H,
} from '../shared/BattleWeatherFx';
import { effectiveBattleScale } from '../../core/systems/BattleTimeScale';

const CONFIG_PATH = 'data/battle-weather-fx';
/** 天氣粒子整批重畫的最小間隔（秒）。所有畫質都不每幀 clear＋重畫（PROG-2-10736：high 原為每幀約 3477 次/分）。 */
const WEATHER_REDRAW_MIN_SEC = 1 / 30;
const TEX_W = 64;
const TEX_H = 64;
/** 上半部（色罩實心區與霧團）的高度 */
const BAND_H = 32;
/** 色罩／雷閃用的實心區（縮進 4 像素，避免雙線性取樣滲到柔邊） */
const SOLID_RECT = new Rect(4, 4, 24, 24);
/** 霧團用的柔邊圓點區 */
const BLOB_RECT = new Rect(32, 0, 32, 32);
/** 小點與光暈用的實心圓區：放右下角，鄰近像素都是透明或近透明，不滲色 */
const DISC_RECT = new Rect(32, 32, WEATHER_DISC_TEX, WEATHER_DISC_TEX);
/** 螢幕尺寸與減少動態偏好的重讀間隔（秒）：不必每步都問 view／localStorage */
const ENV_REFRESH_SEC = 1;

/** 霧團池項目：節點與元件在建立時一次取好，每步不再 getComponent */
interface BlobSlot { node: Node; tf: UITransform; sprite: Sprite }
/** 小點／光暈池項目：d、a 記住上次套用的直徑與透明度，沒變就不重設 */
interface DotSlot extends BlobSlot { d: number; a: number }
interface WeatherFrames { solid: SpriteFrame; blob: SpriteFrame; disc: SpriteFrame }

interface ScreenMetrics {
  /** 小視窗倍率：小點與線寬依縮放倒數放大，上限 2.5 倍；大視窗 1 倍 */
  mul: number;
  /** 線條最小設計像素：依實體畫面高度比例，保證 1080 高約 2.4px、手機高度不低於 2px */
  lineMin: number;
  /** 小點最小設計像素（直徑）：同上比例，1080 高約 3px */
  dotMin: number;
}

/**
 * 螢幕尺寸換算：設計解析度 1920x1080 在小視窗（如 812x375）會被縮到約 0.35 倍，
 * 大視窗 scale 約 1 時線寬只剩 1px 髮絲。這裡同時給「倍率」與「依畫面高度的物理像素下限」，
 * 取大者使用。只影響畫面，不碰數值。
 */
function screenMetrics(): ScreenMetrics {
  const fallback: ScreenMetrics = { mul: 1, lineMin: 0, dotMin: 0 };
  try {
    const frame = view.getFrameSize();
    const design = view.getDesignResolutionSize();
    const scale = Math.min(frame.width / design.width, frame.height / design.height);
    if (!(scale > 0)) return fallback;
    return {
      mul: Math.min(2.5, Math.max(1, 1 / scale)),
      lineMin: weatherMinDesignSize(weatherPhysicalPx(frame.height, WEATHER_LINE_PX_PER_FRAME_H, WEATHER_LINE_PX_MIN, WEATHER_LINE_PX_MAX), scale),
      dotMin: weatherMinDesignSize(weatherPhysicalPx(frame.height, WEATHER_DOT_PX_PER_FRAME_H, WEATHER_DOT_PX_MIN, WEATHER_DOT_PX_MAX), scale),
    };
  } catch {
    return fallback;
  }
}

/** 設計解析度（取不到回傳 0，可視區就用畫布本身） */
function safeDesignSize(): { w: number; h: number } {
  try {
    const d = view.getDesignResolutionSize();
    return { w: d.width, h: d.height };
  } catch {
    return { w: 0, h: 0 };
  }
}

/** 網址參數 weatherFx=off|low|high；非瀏覽器環境回傳 null */
function queryOverride(): string | null {
  try {
    const search = (globalThis as { location?: { search?: string } }).location?.search;
    if (!search) return null;
    const m = /[?&]weatherFx=(off|low|high)\b/.exec(search);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** 實體視窗寬度（像素）；取不到回傳 0，小視窗分級就不套用 */
function physicalFrameWidth(): number {
  try {
    return view.getFrameSize().width;
  } catch {
    return 0;
  }
}

function makeWeatherFrames(): WeatherFrames | null {
  try {
    const texture = new Texture2D();
    texture.reset({ width: TEX_W, height: TEX_H, format: Texture2D.PixelFormat.RGBA8888 });
    const data = new Uint8Array(TEX_W * TEX_H * 4);
    for (let y = 0; y < TEX_H; y++) {
      for (let x = 0; x < TEX_W; x++) {
        let alpha = 255;
        if (y >= BAND_H) {
          // 下半部：右側是小點用的實心圓，左側全透明
          alpha = x >= TEX_W / 2 ? weatherDiscAlpha(x - TEX_W / 2, y - BAND_H) : 0;
        } else if (x >= TEX_W / 2) {
          const c = (BAND_H - 1) / 2;
          const d = Math.hypot(x - TEX_W / 2 - c, y - c) / (BAND_H / 2);
          const t = Math.min(1, Math.max(0, 1 - d));
          alpha = Math.round(t * t * (3 - 2 * t) * 255); // 圓心實、邊緣淡出的柔邊團
        }
        data.set([255, 255, 255, alpha], (y * TEX_W + x) * 4);
      }
    }
    texture.uploadData(data);
    const make = (rect: Rect): SpriteFrame => {
      const f = new SpriteFrame();
      f.texture = texture; // 先設 texture 再設 rect
      f.rect = rect;
      return f;
    };
    return { solid: make(SOLID_RECT), blob: make(BLOB_RECT), disc: make(DISC_RECT) };
  } catch {
    return null;
  }
}

export class WeatherFxLayer {
  private container: Node | null = null;
  private tintNode: Node | null = null;
  private flashNode: Node | null = null;
  private gfx: Graphics | null = null;
  private frames: WeatherFrames | null | undefined;
  private readonly blobPool: BlobSlot[] = [];
  private haloRoot: Node | null = null;
  private dotRoot: Node | null = null;
  private readonly haloPool: DotSlot[] = [];
  private readonly dotPool: DotSlot[] = [];
  private tintTf: UITransform | null = null;
  private tintSprite: Sprite | null = null;
  private flashTf: UITransform | null = null;
  private flashSprite: Sprite | null = null;
  /** 線條依透明度檔位分組的索引池（每步重用，不配置） */
  private readonly toneBuckets: number[][] = [[], [], []];
  private metrics: ScreenMetrics = { mul: 1, lineMin: 0, dotMin: 0 };
  private envAge = 0;
  private reduceMotion = false;

  private config: WeatherFxConfig | null = null;
  private configState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private disabled = false;
  private readonly tier: WeatherFxTier;

  private weather: string | null = null;
  private spec: WeatherFxSpec | null = null;
  private particles: WeatherParticles | null = null;
  private flash: FlashState | null = null;
  private areaW = 0;
  private areaH = 0;
  /** 粒子可視區（棋盤畫面，不含高度適配露出的黑邊）；撒點、繞回與夾制都以它為準 */
  private playW = 0;
  private playH = 0;
  private pendingDt = 0;
  /** 節流用的真實經過秒數（不受戰場加速倍率影響） */
  private pendingRealDt = 0;
  private readonly tmpColor = new Color();
  /** 線條方向快取（角度 NaN 表示尚未算過） */
  private streakAngle = Number.NaN;
  private streakDx = 0;
  private streakDy = 0;

  /** @param getCanvas 疊層所在的 Canvas　@param getAnchor 單位疊層節點；天氣層永遠貼在它的正下方　@param getTimeScale 目前戰場時間倍率 */
  constructor(
    private readonly getCanvas: () => Node | null,
    private readonly getAnchor: () => Node | null,
    private readonly getTimeScale: () => number = effectiveBattleScale,
  ) {
    const forced = queryOverride();
    this.disabled = forced === 'off';
    this.tier = weatherFxTierFor(sys.isMobile, forced);
  }

  /** 設定目前天氣（同樣的天氣重複呼叫無作用）。傳 null 或沒有視覺效果的天氣就整層收起 */
  public setWeather(weather: string | null): void {
    if (this.disabled || weather === this.weather) return;
    this.weather = weather;
    this.ensureConfig();
    this.rebuild();
  }

  /** 目前天氣代碼（測試與除錯用） */
  public currentWeather(): string | null { return this.weather; }

  /** 每幀推進。累積到至少 30Hz（所有畫質）才推進一次；累積的 dt 全數計入，粒子速度不變 */
  public update(dt: number): void {
    if (!this.spec || !this.particles || !this.container?.isValid) return;
    this.keepBelowAnchor();
    if (!this.container.activeInHierarchy) return; // 整層不在畫面上（場景或父層被關）：不推進也不畫
    this.pendingDt += dt;
    this.pendingRealDt += weatherThrottleDt(dt, this.getTimeScale());
    if (this.pendingRealDt < Math.max(this.spec.stepIntervalSec, WEATHER_REDRAW_MIN_SEC)) return;
    this.envAge += this.pendingRealDt;
    this.pendingRealDt = 0;
    if (this.envAge >= ENV_REFRESH_SEC) {
      this.envAge = 0;
      if (loadReduceMotionPref() !== this.reduceMotion) { this.rebuild(); return; } // 玩家中途切換「減少動態」
      this.metrics = screenMetrics();
    }
    const step = Math.min(this.pendingDt, 0.25);
    this.pendingDt = 0;
    this.syncArea();
    stepWeatherParticles(this.particles, this.spec, this.playW, this.playH, step);
    this.draw(step);
  }

  /** 釋放所有節點與貼圖（場景銷毀時呼叫） */
  public destroy(): void {
    if (this.container?.isValid) this.container.destroy();
    this.container = null; this.tintNode = null; this.flashNode = null; this.gfx = null;
    this.clearPools();
    this.tintTf = null; this.tintSprite = null; this.flashTf = null; this.flashSprite = null;
    this.spec = null; this.particles = null; this.flash = null; this.weather = null;
    const frames = this.frames;
    this.frames = undefined;
    if (frames) { frames.solid.texture?.destroy(); frames.solid.destroy(); frames.blob.destroy(); frames.disc.destroy(); }
  }

  // ─── 內部 ────────────────────────────────────────────────────────────────

  /** 丟掉池的參照（節點本身隨 container 一起銷毀） */
  private clearPools(): void {
    this.blobPool.length = 0;
    this.haloPool.length = 0;
    this.dotPool.length = 0;
    this.haloRoot = null;
    this.dotRoot = null;
  }

  private ensureConfig(): void {
    if (this.configState !== 'idle') return;
    this.configState = 'loading';
    resources.load(CONFIG_PATH, JsonAsset, (err, asset) => {
      this.config = !err && asset?.json ? parseWeatherFxConfig(asset.json) : null;
      this.configState = this.config ? 'ready' : 'failed';
      if (this.weather) this.rebuild();
    });
  }

  /** 換天氣：重算規格、重撒粒子、只啟用需要的節點；沒有效果就整層關掉 */
  private rebuild(): void {
    // 小視窗分級用實體視窗寬度判斷（設計寬度會隨高度適配變動，不能拿來判斷螢幕大小）
    this.reduceMotion = loadReduceMotionPref();
    this.envAge = 0;
    this.metrics = screenMetrics();
    this.spec = this.config && this.weather
      ? applySmallScreen(resolveWeatherFxSpec(this.config, this.weather, this.tier, { reduceMotion: this.reduceMotion }), this.config.smallScreen, physicalFrameWidth())
      : null;
    this.particles = null;
    this.flash = null;
    this.pendingDt = 0;
    this.pendingRealDt = 0;
    this.gfx?.clear(); // 新天氣沒有線條時 draw 不會再 clear，這裡清掉上一種天氣的殘影
    if (!this.spec) { this.hideAll(); return; }
    const container = this.ensureNodes();
    if (!container || !this.frames) { this.spec = null; return; }
    this.ensureBlobPool(this.spec.blobs?.count ?? 0);
    const need = weatherDotPoolNeed(this.spec);
    this.ensureDotPool(this.haloPool, this.haloRoot, need.halos);
    this.ensureDotPool(this.dotPool, this.dotRoot, need.dots);
    this.syncArea();
    const seed = (this.config?.seed ?? 1) + hashCode(this.weather ?? '');
    this.particles = spawnWeatherParticles(this.spec, this.playW, this.playH, seed);
    this.flash = this.spec.flash ? createFlashState(this.spec.flash, seed) : null;
    container.active = true;
    this.applyStatic();
    this.draw(0);
  }

  private hideAll(): void {
    if (this.container?.isValid) this.container.active = false;
    this.gfx?.clear();
  }

  private syncArea(): void {
    const tf = this.getCanvas()?.getComponent(UITransform);
    const w = tf?.contentSize.width ?? 1920;
    const h = tf?.contentSize.height ?? 1080;
    if (w === this.areaW && h === this.areaH) return;
    const first = this.areaW === 0;
    this.areaW = w; this.areaH = h;
    const design = safeDesignSize();
    const play = weatherPlayfieldSize(w, h, design.w, design.h);
    const playChanged = play.w !== this.playW || play.h !== this.playH;
    this.playW = play.w; this.playH = play.h;
    if (!first && this.spec && playChanged) this.particles = spawnWeatherParticles(this.spec, play.w, play.h, this.config?.seed ?? 1); // 可視區尺寸變了：重撒
    this.container?.getComponent(UITransform)?.setContentSize(w, h);
    this.applyStatic();
  }

  private ensureNodes(): Node | null {
    if (this.container?.isValid) return this.container;
    const canvas = this.getCanvas();
    if (!canvas?.isValid) return null;
    if (this.frames === undefined) this.frames = makeWeatherFrames();
    if (!this.frames) return null;
    const layer = canvas.layer ?? Layers.Enum.UI_2D;
    const mk = (name: string, parent: Node): Node => { const n = new Node(name); n.layer = layer; parent.addChild(n); return n; };
    this.clearPools(); // 舊 container 已失效時，池裡的節點不能再用
    const container = new Node('WeatherFxLayer');
    container.layer = layer;
    canvas.addChild(container);
    container.addComponent(UITransform).setContentSize(canvas.getComponent(UITransform)?.contentSize ?? new Size(1920, 1080));
    this.container = container;

    // 繪製順序：色罩 → 霧團 → 線條與漣漪 → 光暈 → 小點 → 雷閃
    const tint = mk('Tint', container);
    const tintSprite = tint.addComponent(Sprite);
    tintSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    tintSprite.spriteFrame = this.frames.solid;
    this.tintNode = tint;
    this.tintSprite = tintSprite;
    this.tintTf = tint.getComponent(UITransform);
    this.gfx = mk('Gfx', container).addComponent(Graphics);
    this.haloRoot = mk('Halos', container);
    this.dotRoot = mk('Dots', container);
    const flash = mk('Flash', container);
    const flashSprite = flash.addComponent(Sprite);
    flashSprite.sizeMode = Sprite.SizeMode.CUSTOM;
    flashSprite.spriteFrame = this.frames.solid;
    flash.active = false;
    this.flashNode = flash;
    this.flashSprite = flashSprite;
    this.flashTf = flash.getComponent(UITransform);
    this.keepBelowAnchor();
    return container;
  }

  /**
   * 霧團節點池：依本次天氣需要的數量按需長出（不再固定先建 10 個），之後只重用。
   * 新節點插在色罩之後、線條 Graphics 之前，維持「色罩 → 霧團 → 線條小點 → 雷閃」的繪製順序。
   */
  private ensureBlobPool(need: number): void {
    const container = this.container;
    const frames = this.frames;
    if (!container?.isValid || !frames) return;
    const layer = container.layer;
    while (this.blobPool.length < need) {
      const node = new Node(`Blob${this.blobPool.length}`);
      node.layer = layer;
      container.addChild(node);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = frames.blob;
      node.active = false;
      this.blobPool.push({ node, tf: node.getComponent(UITransform)!, sprite });
    }
    // 補建的節點會排在 Gfx／Flash 後面，統一依序重排：Tint → 霧團 → Gfx → Halos → Dots → Flash
    let idx = 1;
    for (const b of this.blobPool) b.node.setSiblingIndex(idx++);
  }

  /** 小點／光暈節點池：按需長出、之後只重用；顏色與大小快取歸零，讓新天氣重新套用 */
  private ensureDotPool(pool: DotSlot[], root: Node | null, need: number): void {
    const frames = this.frames;
    if (!root?.isValid || !frames) return;
    while (pool.length < need) {
      const node = new Node(`${root.name}${pool.length}`);
      node.layer = root.layer;
      root.addChild(node);
      const sprite = node.addComponent(Sprite);
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      sprite.spriteFrame = frames.disc;
      node.active = false;
      pool.push({ node, tf: node.getComponent(UITransform)!, sprite, d: -1, a: -1 });
    }
    for (const slot of pool) { slot.d = -1; slot.a = -1; }
  }

  /** 保持在單位疊層正下方（單位疊層若被重新排到最底，天氣層跟著下沉） */
  private keepBelowAnchor(): void {
    const c = this.container;
    const a = this.getAnchor();
    if (!c?.isValid || !a?.isValid || c.parent !== a.parent) return;
    const ai = a.getSiblingIndex();
    const ci = c.getSiblingIndex();
    if (ci > ai) c.setSiblingIndex(ai);
  }

  /** 色罩大小與顏色、霧團與小點數量等不隨幀變動的設定 */
  private applyStatic(): void {
    const spec = this.spec;
    if (!spec || !this.tintNode?.isValid) return;
    const t = spec.tint;
    this.tintNode.active = !!t;
    if (t) {
      this.tintTf?.setContentSize(this.areaW + 8, this.areaH + 8);
      this.tmpColor.set(t.color.r, t.color.g, t.color.b, Math.round(t.alpha * 255));
      if (this.tintSprite) this.tintSprite.color = this.tmpColor;
    }
    const blobs = spec.blobs;
    for (let i = 0; i < this.blobPool.length; i++) this.blobPool[i].node.active = !!blobs && i < blobs.count;
    const need = weatherDotPoolNeed(spec);
    for (let i = 0; i < this.haloPool.length; i++) this.haloPool[i].node.active = i < need.halos;
    for (let i = 0; i < this.dotPool.length; i++) this.dotPool[i].node.active = i < need.dots;
    if (this.flashNode?.isValid) {
      this.flashTf?.setContentSize(this.areaW + 8, this.areaH + 8);
      this.flashNode.active = false;
    }
  }

  private draw(dt: number): void {
    const spec = this.spec;
    const ps = this.particles;
    const g = this.gfx;
    if (!spec || !ps || !g) return;
    if (spec.streaks || spec.ripples) g.clear(); // 只有小點的天氣（雪、晴、夜）完全不重繪 Graphics
    const c = this.tmpColor;
    const m = this.metrics;
    const hw = this.playW / 2;
    const hh = this.playH / 2;
    if (spec.blobs) {
      const b = spec.blobs;
      for (let i = 0; i < ps.blobs.length && i < this.blobPool.length; i++) {
        const p: BlobParticle = ps.blobs[i];
        const slot = this.blobPool[i];
        const on = isBlobOnScreen(p, this.areaW / 2, this.areaH / 2);
        if (slot.node.active !== on) slot.node.active = on; // 完全離開畫面的霧團不更新也不參與批次
        if (!on) continue;
        slot.node.setPosition(p.x, p.y, 0);
        slot.tf.setContentSize(p.size, p.size * 0.6);
        c.set(b.color.r, b.color.g, b.color.b, Math.round(Math.min(1, blobAlphaNow(b, p)) * 255));
        slot.sprite.color = c;
      }
    }
    if (spec.streaks) {
      const sk = spec.streaks;
      if (this.streakAngle !== sk.angleDeg) { // 線條角度只在換天氣時變，改變才重算，不每幀配置方向物件
        const d = streakDirection(sk.angleDeg);
        this.streakAngle = sk.angleDeg; this.streakDx = d.dx; this.streakDy = d.dy;
      }
      const dx = this.streakDx, dy = this.streakDy;
      g.lineWidth = Math.max(sk.width * m.mul, m.lineMin);
      g.lineCap = Graphics.LineCap.ROUND;
      collectStreaksByTone(ps, sk, hw, hh, this.toneBuckets); // 一趟分檔並剔除看不見的線，取代原本三趟全掃
      for (let tone = 0; tone < 3; tone++) {
        const bucket = this.toneBuckets[tone];
        if (bucket.length === 0) continue;
        c.set(sk.color.r, sk.color.g, sk.color.b, Math.round(streakAlphaForTone(sk, tone) * 255));
        g.strokeColor = c;
        for (let k = 0; k < bucket.length; k++) {
          const p = ps.streaks[bucket[k]];
          g.moveTo(p.x, p.y);
          g.lineTo(clampToHalf(p.x - dx * p.len, hw), clampToHalf(p.y - dy * p.len, hh));
        }
        g.stroke();
      }
    }
    if (spec.dots) this.drawDots(hw, hh);
    if (spec.ripples) {
      // 水窪漣漪：同一張 Graphics、單一線寬，逐個橢圓描邊（數量上限 12，不增 draw call）
      const r = spec.ripples;
      g.lineWidth = Math.max(r.strokeWidth * m.mul, m.lineMin);
      for (const p of ps.ripples) {
        const a = rippleAlphaNow(p);
        if (a <= 0.002) continue;
        const rx = rippleRadiusNow(p) * m.mul;
        c.set(r.color.r, r.color.g, r.color.b, Math.round(a * 255));
        g.strokeColor = c;
        g.ellipse(clampToHalf(p.x, hw - rx), clampToHalf(p.y, hh - rx * RIPPLE_FLATNESS), rx, rx * RIPPLE_FLATNESS);
        g.stroke();
      }
    }
    if (spec.flash && this.flash && this.flashNode?.isValid) {
      const a = stepFlash(this.flash, spec.flash, dt);
      this.flashNode.active = a > 0.002;
      if (this.flashNode.active) {
        c.set(spec.flash.color.r, spec.flash.color.g, spec.flash.color.b, Math.round(a * 255));
        if (this.flashSprite) this.flashSprite.color = c;
      }
    }
  }

  /** 小點與光暈：移動池裡的 Sprite；直徑取「依倍率放大」與「依畫面高度下限」較大者，位置夾在可視區內（含擺動） */
  private drawDots(hw: number, hh: number): void {
    const d = this.spec?.dots;
    const ps = this.particles;
    if (!d || !ps) return;
    const halo = d.halo;
    for (let i = 0; i < ps.dots.length; i++) {
      const p = ps.dots[i];
      const diameter = Math.max(p.size * this.metrics.mul, this.metrics.dotMin);
      const sway = dotSwayX(d, p);
      if (halo && i < this.haloPool.length) this.placeDot(this.haloPool[i], p, sway, diameter * halo.scale, halo.color, halo.alpha, hw, hh);
      if (i >= this.dotPool.length) continue;
      const slot = this.dotPool[i];
      const on = isDotDrawable(d, p);
      if (slot.node.active !== on) slot.node.active = on;
      if (on) this.placeDot(slot, p, sway, diameter, d.color, Math.min(1, dotAlphaNow(d, p)), hw, hh);
    }
  }

  private placeDot(slot: DotSlot, p: DotParticle, sway: number, diameter: number, color: FxColor, alpha: number, hw: number, hh: number): void {
    const r = diameter / 2;
    slot.node.setPosition(clampToHalf(p.x + sway, hw - r), clampToHalf(p.y, hh - r), 0);
    if (slot.d !== diameter) {
      slot.d = diameter;
      const side = weatherDiscNodeSize(diameter);
      slot.tf.setContentSize(side, side);
    }
    const a = Math.round(alpha * 255);
    if (slot.a !== a) {
      slot.a = a;
      this.tmpColor.set(color.r, color.g, color.b, a);
      slot.sprite.color = this.tmpColor;
    }
  }
}

function hashCode(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
  return h >>> 0;
}
