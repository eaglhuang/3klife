// PROG-2-9353：弓兵箭矢——畫面層小 Sprite 池，不動 core 層；proj_arrow 沒有 prefab，無法走 EffectSystem。
// 1207：命中後箭釘在目標身上淡出（ArrowShotLifecycle），貼圖未就緒時先排隊，不再靜默丟箭。
import { assetManager, Color, ImageAsset, Node, Sprite, SpriteFrame, Texture2D, UITransform, Rect, Size } from 'cc';
import { ATTACK_ARROW_SHOT, ATTACK_ARROW_TEXTURE_PATH } from '../shared/AttackVfxMapping';
import { ARROW_MAX_NODES, ArrowPath, ArrowRuntime, PendingArrowQueue, arrowPosition, chooseArrowSlot, launchArrow, newArrowRuntime, tickArrow } from '../shared/ArrowShotLifecycle';

interface ArrowSlot extends ArrowRuntime { node: Node }

const LOAD_MAX_ATTEMPTS = 3;

export class ArrowShotView {
  private readonly pool: ArrowSlot[] = [];
  private readonly queue = new PendingArrowQueue();
  private frame: SpriteFrame | null = null;
  private disposed = false;
  /** 載入失敗會重試到上限；超過上限才記一次警告並放棄（不再靜默） */
  private loadState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private loadAttempts = 0;

  constructor(private readonly getParent: () => Node | null, private readonly layer: () => number) {}

  public shoot(fromX: number, fromY: number, toX: number, toY: number): void {
    try {
      const path: ArrowPath = { fromX, fromY, toX, toY };
      this.ensureLoaded();
      if (this.loadState === 'failed') return;
      // 貼圖還沒好：排隊，就緒後 update 會補射（超過存活時間的會被丟掉）
      if (this.loadState !== 'ready' || !this.frame) { this.queue.push(path); return; }
      this.spawn(path);
    } catch (error) { console.warn('[ArrowShotView] 射箭演出略過', error); }
  }

  public update(dt: number): void {
    if (this.loadState === 'ready' && this.queue.size > 0) {
      for (const path of this.queue.drain()) this.spawn(path);
    }
    this.queue.age(dt);
    for (const s of this.pool) {
      if (s.phase === 'idle') continue;
      if (!s.node.isValid) { s.phase = 'idle'; continue; }
      tickArrow(s, dt, ATTACK_ARROW_SHOT.flightSec);
      const p = arrowPosition(s);
      s.node.setPosition(p.x, p.y, 0);
      if (s.phase === 'idle') { s.node.active = false; continue; }
      const sprite = s.node.getComponent(Sprite);
      if (sprite && s.phase === 'stick') sprite.color = new Color(255, 255, 255, Math.round(s.alpha * 255));
    }
  }

  private spawn(path: ArrowPath): void {
    const parent = this.getParent();
    if (!parent || !parent.isValid || !this.frame) return;
    // 場景重載後舊節點會失效：先清掉，免得重用到已銷毀的節點
    for (let i = this.pool.length - 1; i >= 0; i--) if (!this.pool[i].node.isValid) this.pool.splice(i, 1);
    const choice = chooseArrowSlot(this.pool, ARROW_MAX_NODES);
    if (choice.kind === 'none') return; // 全部都在飛：放棄這一支（上限保護）
    let slot: ArrowSlot;
    if (choice.kind === 'reuse') {
      slot = this.pool[choice.index];
    } else {
      const node = new Node('ArrowShot');
      node.layer = this.layer();
      const sprite = node.addComponent(Sprite);
      sprite.spriteFrame = this.frame;
      sprite.sizeMode = Sprite.SizeMode.CUSTOM;
      node.getComponent(UITransform)?.setContentSize(new Size(ATTACK_ARROW_SHOT.width, ATTACK_ARROW_SHOT.height));
      slot = { ...newArrowRuntime(), node };
      this.pool.push(slot);
    }
    if (slot.node.parent !== parent) parent.addChild(slot.node);
    launchArrow(slot, path);
    slot.node.setPosition(path.fromX, path.fromY, 0);
    slot.node.angle = Math.atan2(path.toY - path.fromY, path.toX - path.fromX) * 180 / Math.PI;
    const sprite = slot.node.getComponent(Sprite);
    if (sprite) sprite.color = Color.WHITE;
    slot.node.active = true;
  }

  /** 戰場結束：自己 new 的貼圖要自己銷毀 */
  public dispose(): void {
    this.disposed = true;
    this.queue.clear();
    const texture = this.frame?.texture;
    this.frame?.destroy();
    texture?.destroy();
    this.frame = null;
    this.loadState = 'idle';
  }

  private ensureLoaded(): void {
    if (this.disposed || this.loadState !== 'idle') return;
    const bundle = assetManager.getBundle('vfx_core');
    if (!bundle) return; // bundle 還沒載好：不算失敗，箭先排隊
    this.loadState = 'loading';
    this.loadAttempts++;
    bundle.load(ATTACK_ARROW_TEXTURE_PATH, ImageAsset, (err, image) => {
      if (this.disposed) return;
      try {
        if (err || !image) throw err ?? new Error('arrow texture missing');
        const texture = new Texture2D();
        texture.image = image;
        const frame = new SpriteFrame();
        frame.packable = false; // 不進動態合圖：銷毀時才不會連共用合圖一起毀
        // 先設 texture 再設 rect，否則 rect 會被重設
        frame.texture = texture;
        frame.rect = new Rect(0, 0, image.width, image.height);
        this.frame = frame;
        this.loadState = 'ready';
      } catch (error) {
        this.loadState = 'idle';
        this.giveUpIfExhausted(error);
      }
    });
  }

  private giveUpIfExhausted(error: unknown): void {
    if (this.loadAttempts < LOAD_MAX_ATTEMPTS) return; // 下一箭再試
    this.loadState = 'failed';
    this.queue.clear();
    console.warn(`[ArrowShotView] 箭矢貼圖載入失敗（已試 ${this.loadAttempts} 次），弓兵箭矢演出停用`, error);
  }
}
