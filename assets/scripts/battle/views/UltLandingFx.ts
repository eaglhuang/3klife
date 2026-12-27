// @spec-source → Issue #2139（奧義漫畫分鏡 cut-in）；1226-d 收尾重做
/**
 * UltLandingFx — 奧義特寫收掉後，在目標位置落地：地面裂光、震波、塵土、碎石（0.45 秒），播完才接傷害演出。
 * 節點整場只建一組、重複使用；播放中攔截點擊，點一下直接結束。時間用真實時鐘，不受戰場暫停影響。
 *
 * Unity 對照：一個 Burst 型 ParticleSystem Prefab，Stop Action = Callback。
 */
import { BlockInputEvents, Color, Component, Node, Tween, UIOpacity, UITransform, Vec3, _decorator } from 'cc';
import { LANDING_SECONDS, landingPieces, sampleLanding, type LandingPiece } from '../../ui/core/UltOutroTimeline';
import { makeFxSprite, ultFxFrame, type FxSprite } from '../../ui/core/UltFxFrames';
import { NodeRecycler } from '../../core/systems/NodeRecycler';

const { ccclass } = _decorator;

const NODE = 'UltLandingFx';
const DUST_COUNT = 14;
const ROCK_COUNT = 18;
/** 棋盤是斜視角：地面的圓要壓扁 */
const GROUND_SQUASH = 0.46;
/** 震波基準半徑：畫面短邊的比例 */
const RADIUS_RATIO = 0.26;

@ccclass('UltLandingDriver')
class UltLandingDriver extends Component {
  public tick: (() => void) | null = null;
  public closed: (() => void) | null = null;
  public tap: (() => void) | null = null;
  protected update(): void { this.tick?.(); }
  protected onDestroy(): void { this.closed?.(); }
}

/** 落地特效的節點池：播完不銷毀，連播時重用；離開戰場 destroy() 時 clear */
const landingNodes = new NodeRecycler<Node>(2);

interface LandingParts {
  driver: UltLandingDriver;
  scorch: FxSprite;
  ring: FxSprite;
  core: FxSprite;
  dust: FxSprite[];
  rocks: FxSprite[];
}
const landingParts = new WeakMap<Node, LandingParts>();

/** 重用前把整棵子樹歸位：停掉殘留 tween，位置、縮放、旋轉、透明度回到預設 */
function resetLandingNodes(root: Node): void {
  const walk = (n: Node): void => {
    Tween.stopAllByTarget(n);
    n.setPosition(0, 0, 0);
    n.setScale(1, 1, 1);
    n.angle = 0;
    const opacity = n.getComponent(UIOpacity);
    if (opacity) opacity.opacity = 255;
    for (const child of n.children) walk(child);
  };
  walk(root);
  const parts = landingParts.get(root);
  if (parts) {
    parts.driver.tick = null;
    parts.driver.closed = null;
    parts.driver.tap = null;
  }
}

export class UltLandingFx {
  private root: Node | null = null;
  private driver: UltLandingDriver | null = null;
  private scorch!: FxSprite;
  private ring!: FxSprite;
  private core!: FxSprite;
  private dust: FxSprite[] = [];
  private rocks: FxSprite[] = [];
  private readonly dustSpec = landingPieces(DUST_COUNT, 0.13);
  private readonly rockSpec = landingPieces(ROCK_COUNT, 0.41);
  private radius = 100;
  private finish: (() => void) | null = null;

  /** 在 parent 內的世界座標 world 落地；取不到節點就立刻結束，不擋住傷害演出 */
  public play(parent: Node, world: Vec3, reduceMotion: boolean): Promise<void> {
    this.finish?.();
    const host = parent.isValid ? parent.getComponent(UITransform) : null;
    if (!host) return Promise.resolve();
    this.radius = Math.min(host.width, host.height) * RADIUS_RATIO;
    if (!this.root?.isValid) this.build(parent.layer);
    const root = this.root!;
    root.getComponent(UITransform)!.setContentSize(host.width * 2, host.height * 2);
    root.removeFromParent();
    parent.addChild(root);
    root.setPosition(host.convertToNodeSpaceAR(world));
    root.active = true;
    const t0 = Date.now();
    return new Promise<void>((resolve) => {
      const done = (): void => {
        if (this.finish !== done) return;
        this.finish = null;
        if (this.driver?.isValid) this.driver.tick = null;
        if (this.root?.isValid) this.root.active = false;
        resolve();
      };
      this.finish = done;
      const tick = (): void => {
        const t = (Date.now() - t0) / 1000;
        if (t >= LANDING_SECONDS) { done(); return; }
        this.apply(t, reduceMotion);
      };
      this.driver!.tick = tick;
      tick();
      // 節點若被關掉就不再每幀更新：真實時間保底，傷害演出一定接得下去
      setTimeout(done, LANDING_SECONDS * 1000 + 150);
    });
  }

  /** 離開戰場：播放中的結束，節點歸池後清空池（不留到下一場） */
  public destroy(): void {
    this.finish?.();
    if (this.root?.isValid) landingNodes.release(NODE, this.root);
    this.root = null;
    this.driver = null;
    this.dust = [];
    this.rocks = [];
    landingNodes.clear();
  }

  private build(layer: number): void {
    const root = landingNodes.acquire(NODE, () => buildLandingNodes(layer), resetLandingNodes);
    const parts = landingParts.get(root)!;
    this.root = root;
    this.driver = parts.driver;
    this.scorch = parts.scorch;
    this.core = parts.core;
    this.dust = parts.dust;
    this.ring = parts.ring;
    this.rocks = parts.rocks;
    // 點擊與銷毀回呼綁到目前這次播放的實例
    parts.driver.tap = () => this.finish?.();
    parts.driver.closed = () => this.finish?.();
  }

  private apply(t: number, reduceMotion: boolean): void {
    const s = sampleLanding(t, reduceMotion);
    const r = this.radius;
    place(this.scorch, 0, 0, r * 1.7, r * 1.7 * GROUND_SQUASH, s.scorch);
    // 環的亮線在貼圖 0.82 處：換算成實際半徑
    const ring = (r * 2 * s.ring) / 0.82;
    place(this.ring, 0, 0, ring, ring * GROUND_SQUASH, s.ringAlpha);
    place(this.core, 0, 0, r * 0.9, r * 0.6, s.core);
    this.dustSpec.forEach((p, i) => {
      const reach = r * p.reach * (0.35 + 0.75 * s.dust);
      const size = r * p.size * (0.45 + 0.55 * s.dust);
      place(this.dust[i], Math.cos(p.angle) * reach, Math.sin(p.angle) * reach * GROUND_SQUASH + r * 0.22 * p.lift * s.dust, size, size * 0.62, s.dustAlpha);
      this.dust[i].node.angle = p.shade * 360;
    });
    this.rockSpec.forEach((p, i) => {
      const reach = r * p.reach * 1.35 * s.rock;
      const arc = 4 * s.rock * (1 - s.rock) * r * 0.75 * p.lift;
      const size = r * 0.1 * p.size;
      place(this.rocks[i], Math.cos(p.angle) * reach, Math.sin(p.angle) * reach * GROUND_SQUASH + arc, size, size, s.rockAlpha);
      this.rocks[i].node.angle = (p.shade - 0.5) * 720 * s.rock;
    });
  }
}

/** 建立落地特效的整組節點（只在池子沒有可用節點時呼叫） */
function buildLandingNodes(layer: number): Node {
  const root = new Node(NODE);
  root.layer = layer;
  root.addComponent(UITransform);
  root.addComponent(BlockInputEvents);
  const driver = root.addComponent(UltLandingDriver);
  root.on(Node.EventType.TOUCH_END, () => driver.tap?.());
  root.on(Node.EventType.MOUSE_UP, () => driver.tap?.());
  const add = (name: string, kind: 'dust' | 'ring' | 'rock', color: Color): FxSprite => {
    const fx = makeFxSprite(`${NODE}${name}`, layer, 100, 100, ultFxFrame(kind), color);
    root.addChild(fx.node);
    return fx;
  };
  const dustSpec = landingPieces(DUST_COUNT, 0.13);
  const rockSpec = landingPieces(ROCK_COUNT, 0.41);
  const scorch = add('Scorch', 'dust', new Color(34, 25, 18, 255));
  const core = add('Core', 'dust', new Color(255, 214, 140, 255));
  const dust = dustSpec.map((p, i) => add(`Dust${i}`, 'dust', shade(p, [150, 122, 92], [232, 208, 170])));
  // 震波壓在塵土上面，不然會被塵團蓋掉
  const ring = add('Ring', 'ring', new Color(255, 236, 200, 255));
  const rocks = rockSpec.map((p, i) => add(`Rock${i}`, 'rock', shade(p, [104, 84, 62], [176, 146, 108])));
  landingParts.set(root, { driver, scorch, ring, core, dust, rocks });
  return root;
}

function shade(p: LandingPiece, dark: readonly number[], lit: readonly number[]): Color {
  const mix = (i: number): number => Math.round(dark[i] + (lit[i] - dark[i]) * p.shade);
  return new Color(mix(0), mix(1), mix(2), 255);
}

function place(fx: FxSprite, x: number, y: number, w: number, h: number, alpha: number): void {
  fx.node.setPosition(x, y, 0);
  fx.node.getComponent(UITransform)!.setContentSize(w, h);
  fx.opacity.opacity = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
}
