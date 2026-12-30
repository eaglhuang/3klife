// PROG-2-9407：落腳揚塵粒子（2D 疊層）。一顆顆小塵粒往上飄、慢慢放大、淡出。
// 自寫輕量版：專案沒有現成的 2D 腳下塵土積木（ParticleSystem2D 沒人用、vfx-block-registry 都是大型 3D 煙霧）。
// 不用 tween：逐幀自己推進每顆粒子，節點是否啟用都不影響進度（引擎不推進未啟用節點上的 tween）。
// 手機記憶體優先：節點池有上限、共用一張程式產生的柔邊圓點貼圖，池滿就略過不新建。
import { Color, Graphics, JsonAsset, Layers, Node, Sprite, SpriteFrame, Texture2D, UITransform, resources, sys } from 'cc';
import { DUST_START_ALPHA, MOVE_DUST_POOL_MAX_DESKTOP, MoveDustSpec, MoveDustTuning, dustCountFor, resolveMoveDustTuning, rollDustParticle, scaleDustCount } from '../shared/MoveFeedback';
import { DEPLOY_DEBRIS, DEPLOY_IMPACT_RING, LandingMaterial } from '../shared/DeployLanding';
import { decorativeFxEnabled } from '../shared/ReduceMotionGate';
import { loadReduceMotionPref } from '../../core/systems/BattleSettingsView';

/**
 * 粒子池上限（桌機）。估法：每次落腳帶頭者 4～7 顆（騎兵 7～10、沙漠再 ×1.25）＋兩名隊員減量，一般約 11 顆；
 * 步態倍率封頂 2.2 時約每 0.18 秒落一腳、塵粒壽命最長 0.9 秒，單隊同時存活約 50 顆。
 * 實機三隊同走時 120 顆會滿（11/19 量到 116），放寬到 160；再多的就略過（缺幾顆塵看不出來，節點不再增加）。
 * 手機（窄螢幕／低階）改用 data/move-dust-vfx.json 的 lowEnd（預設池 64、每步粒子數 ×0.6），見 resolveMoveDustTuning。
 */
export const DUST_PARTICLE_POOL_MAX = MOVE_DUST_POOL_MAX_DESKTOP;

/** 資料檔 data/move-dust-vfx.json（PROG-2-11068）的形狀；讀不到時用 MoveFeedback 的預設。 */
interface MoveDustVfxConfig { version: number; lowEnd?: Partial<MoveDustTuning> }
let dustVfxCfg: MoveDustVfxConfig | null = null;
let dustVfxLoading = false;
/** 讀 resources/data/move-dust-vfx.json（只讀一次）。讀到前回傳 null，呼叫端退回預設後再試。 */
function getMoveDustVfxConfig(): MoveDustVfxConfig | null {
  if (!dustVfxCfg && !dustVfxLoading) {
    dustVfxLoading = true;
    resources.load('data/move-dust-vfx', JsonAsset, (err, asset) => {
      if (!err && asset) dustVfxCfg = asset.json as MoveDustVfxConfig;
      else dustVfxLoading = false;
    });
  }
  return dustVfxCfg;
}
/** 落地圈同時存活上限（連續多隊落地時輪用，超過就略過）。 */
const ringColor = new Color(); // 落地環每幀重用，不每幀 new（PROG-2-12133）
const IMPACT_RING_POOL_MAX = 4;
/** 貼圖邊長（像素）。小粒子不需要大圖，32×32 RGBA 只有 4KB。 */
const DOT_TEXTURE_SIZE = 32;

interface ImpactRing {
  node: Node;
  g: Graphics;
  alive: boolean;
  t: number;
  x: number;
  y: number;
}

interface Particle {
  node: Node;
  sprite: Sprite;
  color: Color;
  /** 起始不透明度（0–255）；揚塵與碎屑各自決定 */
  alpha0: number;
  alive: boolean;
  t: number;
  life: number;
  x0: number;
  y0: number;
  /** 水平位移總量（已含朝向，往身後） */
  dx: number;
  dy: number;
  s0: number;
  s1: number;
}

/** 產生圓點貼圖：白色、邊緣銳利（只留約 12% 半徑的細軟邊抗鋸齒），顏色交給 Sprite.color 上色；顆粒才不會糊成團。 */
const DOT_EDGE_SOFT = 0.12;
function makeSoftDotFrame(): SpriteFrame | null {
  try {
    const size = DOT_TEXTURE_SIZE;
    const texture = new Texture2D();
    texture.reset({ width: size, height: size, format: Texture2D.PixelFormat.RGBA8888 });
    const data = new Uint8Array(size * size * 4);
    const center = (size - 1) / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot(x - center, y - center) / (size / 2);
        const t = Math.min(1, Math.max(0, (1 - d) / DOT_EDGE_SOFT));
        const alpha = t * t * (3 - 2 * t); // 只在最外緣短距離 smoothstep，內部實心
        data.set([255, 255, 255, Math.round(alpha * 255)], (y * size + x) * 4);
      }
    }
    texture.uploadData(data);
    const frame = new SpriteFrame();
    frame.texture = texture;
    return frame;
  } catch {
    return null;
  }
}

/** 把 0→1 的進度做成快出慢收（塵粒剛揚起時動得快、之後飄緩）。 */
const easeOut = (u: number): number => 1 - (1 - u) * (1 - u);

export class MoveDustEmitter {
  private container: Node | null = null;
  private frame: SpriteFrame | null | undefined;
  private readonly pool: Particle[] = [];
  private readonly rings: ImpactRing[] = [];
  private cachedTuning: MoveDustTuning | null = null;

  constructor(private readonly getParent: () => Node | null, private readonly layer: () => number = () => Layers.Enum.UI_2D) {}

  /**
   * 在腳點 (x, y) 揚起一次塵（座標與 SpineUnitOverlay 的單位節點同一個父節點）。
   * @param facing 單位面向；塵粒往面向的反側（身後）散開
   * @param isLeader 帶頭者揚滿量，小隊隊員減量
   */
  public emit(x: number, y: number, facing: 1 | -1, spec: MoveDustSpec, isLeader = true): void {
    if (!decorativeFxEnabled(loadReduceMotionPref())) return; // 減少動態：落腳塵不生成
    const count = scaleDustCount(dustCountFor(spec, isLeader), this.tuning().countScale);
    for (let i = 0; i < count; i++) {
      const p = this.acquire();
      if (!p) return; // 池滿：略過，不新建
      const roll = rollDustParticle(spec);
      p.t = 0;
      p.life = roll.lifeSec;
      p.x0 = x + roll.jitterX;
      p.y0 = y + roll.jitterY;
      p.dx = -facing * roll.drift;
      p.dy = roll.rise;
      p.s0 = roll.startSize / DOT_TEXTURE_SIZE;
      p.s1 = p.s0 * roll.endScale;
      p.alpha0 = Math.round(DUST_START_ALPHA * 255);
      p.color.set(roll.color.r, roll.color.g, roll.color.b, p.alpha0);
      p.sprite.color = p.color;
      p.node.setPosition(p.x0, p.y0, 0);
      p.node.setScale(p.s0, p.s0, 1);
      p.alive = true;
      p.node.active = true;
    }
  }

  /**
   * 落地碎屑（PROG-2-10875）：依地形材質的小碎塊往兩側彈開再落下，沿用同一個粒子池（不新建貼圖）。
   */
  public emitDebris(x: number, y: number, material: LandingMaterial): void {
    if (!decorativeFxEnabled(loadReduceMotionPref())) return; // 減少動態：落地碎屑不生成
    const spec = DEPLOY_DEBRIS[material];
    for (let i = 0; i < spec.count; i++) {
      const p = this.acquire();
      if (!p) return;
      const side = i % 2 === 0 ? 1 : -1;
      const c = spec.colors[i % spec.colors.length];
      p.t = 0;
      p.life = spec.lifeSec * (0.8 + 0.4 * Math.random());
      p.x0 = x + side * 4;
      p.y0 = y;
      p.dx = side * spec.spreadPx * (0.5 + 0.5 * Math.random());
      p.dy = spec.riseHeightPx * (0.6 + 0.4 * Math.random());
      p.s0 = spec.sizePx / DOT_TEXTURE_SIZE;
      p.s1 = p.s0 * 0.7;
      p.alpha0 = 255;
      p.color.set(c[0], c[1], c[2], 255);
      p.sprite.color = p.color;
      p.node.setPosition(p.x0, p.y0, 0);
      p.node.setScale(p.s0, p.s0, 1);
      p.alive = true;
      p.node.active = true;
    }
  }

  /** 落地圈（PROG-2-10875）：腳下一圈橢圓線向外擴散淡出；池滿略過。畫在地面層，單位之下。 */
  public emitImpactRing(x: number, y: number): void {
    if (!decorativeFxEnabled(loadReduceMotionPref())) return; // 減少動態：落地衝擊環不生成
    const ring = this.acquireRing();
    if (!ring) return;
    ring.t = 0;
    ring.x = x;
    ring.y = y;
    ring.alive = true;
    ring.node.setPosition(x, y, 0);
    ring.node.active = true;
  }

  /** 每幀推進；要在單位疊層排序之後呼叫，容器才會被放回最底層（塵在單位後面，不擋單位與跳字）。 */
  public update(dt: number): void {
    for (const p of this.pool) {
      if (!p.alive) continue;
      p.t += dt;
      if (p.t >= p.life || !p.node.isValid) {
        p.alive = false;
        if (p.node.isValid) p.node.active = false;
        continue;
      }
      const u = p.t / p.life;
      const e = easeOut(u);
      const s = p.s0 + (p.s1 - p.s0) * u;
      p.node.setPosition(p.x0 + p.dx * e, p.y0 + p.dy * e, 0);
      p.node.setScale(s, s, 1);
      p.color.a = Math.round(p.alpha0 * (1 - u * u * u)); // 大半壽命維持濃度、最後才淡出，顆粒看得清楚
      p.sprite.color = p.color;
    }
    for (const r of this.rings) {
      if (!r.alive) continue;
      r.t += dt;
      if (r.t >= DEPLOY_IMPACT_RING.lifeSec || !r.node.isValid) {
        r.alive = false;
        if (r.node.isValid) { r.g.clear(); r.node.active = false; }
        continue;
      }
      const u = r.t / DEPLOY_IMPACT_RING.lifeSec;
      const k = DEPLOY_IMPACT_RING.startScale + (DEPLOY_IMPACT_RING.endScale - DEPLOY_IMPACT_RING.startScale) * easeOut(u);
      const g = r.g;
      g.clear();
      g.lineWidth = DEPLOY_IMPACT_RING.lineWidthPx;
      ringColor.set(235, 225, 200, Math.round(255 * DEPLOY_IMPACT_RING.alpha * (1 - u)));
      g.strokeColor = ringColor;
      g.ellipse(0, 0, DEPLOY_IMPACT_RING.rxPx * k, DEPLOY_IMPACT_RING.ryPx * k);
      g.stroke();
    }
    // 單位疊層每幀重排 sibling index，容器要跟著送回最底
    if (this.container?.isValid && this.container.getSiblingIndex() !== 0) this.container.setSiblingIndex(0);
  }

  /** 揚塵容器（地面層），給單位疊層排序時固定壓在單位底下（PROG-2-9708） */
  public groundNode(): Node | null {
    return this.container?.isValid ? this.container : null;
  }

  /** 釋放所有節點與貼圖（場景銷毀時呼叫）。 */
  public destroy(): void {
    if (this.container?.isValid) this.container.destroy();
    this.container = null;
    this.pool.length = 0;
    this.rings.length = 0;
    const frame = this.frame;
    this.frame = undefined;
    if (frame) { frame.texture?.destroy(); frame.destroy(); }
  }

  private ensureContainer(): Node | null {
    if (this.container?.isValid) return this.container;
    const parent = this.getParent();
    if (!parent?.isValid) return null;
    const node = new Node('MoveDustLayer');
    node.layer = this.layer();
    parent.addChild(node);
    node.setSiblingIndex(0);
    this.container = node;
    return node;
  }

  private acquireRing(): ImpactRing | null {
    for (const r of this.rings) if (!r.alive && r.node.isValid) return r;
    if (this.rings.length >= IMPACT_RING_POOL_MAX) return null;
    const container = this.ensureContainer();
    if (!container) return null;
    const node = new Node('DeployImpactRing');
    node.layer = this.layer();
    node.addComponent(UITransform).setContentSize(DEPLOY_IMPACT_RING.rxPx * 2, DEPLOY_IMPACT_RING.ryPx * 2);
    const g = node.addComponent(Graphics);
    node.active = false;
    container.addChild(node);
    const ring: ImpactRing = { node, g, alive: false, t: 0, x: 0, y: 0 };
    this.rings.push(ring);
    return ring;
  }

  /** 揚塵調校（桌機固定、手機讀資料檔）；資料檔讀到後才快取，讀到前用預設。 */
  private tuning(): MoveDustTuning {
    if (this.cachedTuning) return this.cachedTuning;
    const cfg = getMoveDustVfxConfig();
    if (!cfg) return resolveMoveDustTuning(null, sys.isMobile);
    this.cachedTuning = resolveMoveDustTuning(cfg.lowEnd, sys.isMobile);
    return this.cachedTuning;
  }

  private acquire(): Particle | null {
    for (const p of this.pool) if (!p.alive && p.node.isValid) return p;
    if (this.pool.length >= this.tuning().poolMax) return null;
    if (this.frame === undefined) this.frame = makeSoftDotFrame();
    const container = this.ensureContainer();
    if (!this.frame || !container) return null;
    const node = new Node('MoveDust');
    node.layer = this.layer();
    node.addComponent(UITransform).setContentSize(DOT_TEXTURE_SIZE, DOT_TEXTURE_SIZE);
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = this.frame;
    node.active = false;
    container.addChild(node);
    const particle: Particle = { node, sprite, color: new Color(), alpha0: 255, alive: false, t: 0, life: 1, x0: 0, y0: 0, dx: 0, dy: 0, s0: 1, s1: 1 };
    this.pool.push(particle);
    return particle;
  }
}
